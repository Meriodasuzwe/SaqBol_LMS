import createDOMPurify from 'dompurify';

const YOUTUBE_EMBED_HOSTS = new Set([
    'www.youtube.com',
    'youtube.com',
    'www.youtube-nocookie.com',
]);

const FORBIDDEN_TAGS = [
    'script', 'style', 'form', 'input', 'button', 'textarea', 'select',
    'option', 'optgroup', 'fieldset', 'label', 'object', 'embed', 'applet',
    'base', 'link', 'meta', 'noscript', 'template', 'dialog', 'portal',
    'slot', 'annotation-xml', 'foreignobject',
];

const UNSAFE_STYLE_PATTERN = /(?:url\s*\(|expression\s*\(|javascript\s*:|-moz-binding\s*:|@import\b|behavior\s*:)/i;

const PURIFY_CONFIG = {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ADD_TAGS: ['semantics', 'annotation', 'iframe'],
    ADD_ATTR: ['encoding', 'target', 'rel', 'allow', 'allowfullscreen', 'frameborder'],
    FORBID_TAGS: FORBIDDEN_TAGS,
};

function escapeHtmlFallback(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isAllowedYoutubeEmbed(src) {
    if (typeof src !== 'string' || !src.trim()) return false;
    try {
        const parsed = new URL(src.trim());
        return (
            parsed.protocol === 'https:' &&
            parsed.username === '' &&
            parsed.password === '' &&
            YOUTUBE_EMBED_HOSTS.has(parsed.hostname.toLowerCase()) &&
            /^\/embed\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
        );
    } catch {
        return false;
    }
}

function removeNode(node) {
    if (node.parentNode) {
        node.parentNode.removeChild(node);
    } else if (typeof node.remove === 'function') {
        node.remove();
    }
}

export function createRichHtmlSanitizer(hostWindow = typeof window !== 'undefined' ? window : null) {
    const purifier = hostWindow ? createDOMPurify(hostWindow) : null;

    if (!purifier || !purifier.isSupported) {
        return function sanitizeWithoutDom(html) {
            if (typeof html !== 'string' || !html) return '';
            return escapeHtmlFallback(html);
        };
    }

    purifier.addHook('uponSanitizeElement', (node, data) => {
        if (data.tagName === 'iframe') {
            const src = typeof node.getAttribute === 'function' ? node.getAttribute('src') : '';
            if (!isAllowedYoutubeEmbed(src)) {
                removeNode(node);
            }
        }
    });

    purifier.addHook('afterSanitizeAttributes', (node) => {
        if (typeof node.getAttribute !== 'function') return;
        const tagName = (node.nodeName || '').toLowerCase();

        if (tagName === 'iframe') {
            node.removeAttribute('srcdoc');
            if (!isAllowedYoutubeEmbed(node.getAttribute('src'))) {
                removeNode(node);
                return;
            }
        } else {
            node.removeAttribute('allow');
            node.removeAttribute('allowfullscreen');
            node.removeAttribute('frameborder');
        }

        if (tagName === 'a' && (node.getAttribute('target') || '').toLowerCase() === '_blank') {
            const relTokens = (node.getAttribute('rel') || '')
                .split(/\s+/)
                .map(token => token.trim().toLowerCase())
                .filter(token => token && token !== 'opener');
            for (const required of ['noopener', 'noreferrer']) {
                if (!relTokens.includes(required)) relTokens.push(required);
            }
            node.setAttribute('rel', relTokens.join(' '));
        }

        const styleValue = node.getAttribute('style');
        if (styleValue !== null && UNSAFE_STYLE_PATTERN.test(styleValue)) {
            node.removeAttribute('style');
        }
    });

    return function sanitizeRichHtml(html) {
        if (typeof html !== 'string' || !html) return '';
        return purifier.sanitize(html, PURIFY_CONFIG);
    };
}

export const sanitizeRichHtml = createRichHtmlSanitizer();
