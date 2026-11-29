import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { parse } from '@babel/parser';
import { JSDOM } from 'jsdom';
import katex from 'katex';
import { createRichHtmlSanitizer } from '../src/utils/sanitizeHtml.js';

const dom = new JSDOM('');
const sanitize = createRichHtmlSanitizer(dom.window);

test('strips executable scripts, event handlers, and SVG/MathML namespace escape payloads', () => {
    const dirty = [
        '<p onclick="window.__xss=1">Synthetic paragraph</p>',
        '<script>window.__xss = 2;</script>',
        '<svg onload="window.__xss=3"><foreignObject><iframe src="javascript:alert(1)"></iframe></foreignObject></svg>',
        '<math><annotation-xml encoding="text/html"><img src=x onerror="window.__xss=4"></annotation-xml></math>',
    ].join('');

    const clean = sanitize(dirty);
    assert.ok(clean.includes('<p>Synthetic paragraph</p>'));
    assert.equal(clean.includes('<script'), false);
    assert.equal(clean.includes('onclick'), false);
    assert.equal(clean.includes('onload'), false);
    assert.equal(clean.includes('onerror'), false);
    assert.equal(clean.includes('foreignObject'), false);
    assert.equal(clean.includes('annotation-xml'), false);
    assert.equal(clean.includes('javascript:'), false);
});

test('forbids style tags, embedded forms, inputs, and plugin objects to prevent UI spoofing', () => {
    const dirty = '<style>body{display:none}</style><form action="https://evil.test"><input name="token"><button>Send</button></form><object data="x"></object><p>Kept text</p>';
    const clean = sanitize(dirty);
    assert.ok(clean.includes('<p>Kept text</p>'));
    for (const tag of ['<style', '<form', '<input', '<button', '<object']) {
        assert.equal(clean.toLowerCase().includes(tag), false, `Expected ${tag} to be stripped`);
    }
});

test('blocks dangerous URL schemes while keeping safe links, media images, and rel=noopener noreferrer', () => {
    const dirty = [
        '<a href="javascript:alert(1)">Bad JS</a>',
        '<a href="data:text/html,<script>alert(1)</script>">Bad Data</a>',
        '<a href="https://example.org/docs" target="_blank" rel="opener">External Docs</a>',
        '<img src="/api/media/course_images/diagram.png" alt="Diagram">',
    ].join('');

    const clean = sanitize(dirty);
    assert.equal(clean.includes('javascript:'), false);
    assert.equal(clean.includes('data:text/html'), false);
    assert.ok(clean.includes('href="https://example.org/docs"'));
    assert.match(clean, /rel="noopener noreferrer"/);
    assert.equal(/\brel="[^"]*\bopener\b/.test(clean), false);
    assert.ok(clean.includes('<img src="/api/media/course_images/diagram.png" alt="Diagram">'));
});

test('allows only HTTPS YouTube embed iframes without srcdoc and removes all other iframes', () => {
    const allowed = sanitize(
        '<div data-youtube-video=""><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=5" srcdoc="<script>alert(1)</script>" allowfullscreen="true"></iframe></div>'
    );
    assert.ok(allowed.includes('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=5'));
    assert.equal(allowed.includes('srcdoc'), false);

    for (const badSrc of [
        'https://evil.example/embed/dQw4w9WgXcQ',
        'http://www.youtube.com/embed/dQw4w9WgXcQ',
        'https://user:pass@www.youtube.com/embed/dQw4w9WgXcQ',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'javascript:alert(1)',
    ]) {
        const cleaned = sanitize(`<iframe src="${badSrc}"></iframe>`);
        assert.equal(cleaned.includes('<iframe'), false, `Unexpectedly kept iframe for ${badSrc}`);
    }
});

test('preserves TipTap tables, code blocks, safe text-align styles, and strips CSS url()/expression()', () => {
    const rich = [
        '<h2 style="text-align: center">SQL Joins</h2>',
        '<table><thead><tr><th>Left</th><th>Right</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
        '<pre><code>SELECT * FROM topics WHERE id &gt; 0;</code></pre>',
        '<p style="background-image: url(https://tracker.invalid/pixel.png)">Styled paragraph</p>',
    ].join('');

    const clean = sanitize(rich);
    assert.ok(clean.includes('style="text-align: center"'));
    assert.ok(clean.includes('<table><thead><tr><th>Left</th><th>Right</th></tr></thead>'));
    assert.ok(clean.includes('<code>SELECT * FROM topics WHERE id &gt; 0;</code>'));
    assert.equal(clean.includes('url('), false);
    assert.ok(clean.includes('<p>Styled paragraph</p>'));
});

test('preserves KaTeX HTML, MathML semantics/annotation, and stretchy SVG roots while stripping injected handlers', () => {
    const formulaHtml = katex.renderToString('\\frac{\\sqrt{x^2 + 1}}{2}', { displayMode: true, throwOnError: false });
    const clean = sanitize(`${formulaHtml}<img src="x" onerror="alert(1)">`);

    assert.ok(clean.includes('class="katex-display"'));
    assert.ok(clean.includes('<semantics>'));
    assert.ok(clean.includes('<annotation encoding="application/x-tex">\\frac{\\sqrt{x^2 + 1}}{2}</annotation>'));
    assert.ok(clean.includes('<svg'));
    assert.ok(clean.includes('<path'));
    assert.equal(clean.includes('onerror'), false);
});

test('neutralizes quote-breakout and attribute-math attempts when LessonPage renderMath precedes sanitization', () => {
    const lessonSource = readFileSync(new URL('../src/LessonPage.jsx', import.meta.url), 'utf8');
    const lessonAst = parse(lessonSource, { sourceType: 'module', plugins: ['jsx'] });
    let renderMathInit = null;
    for (const node of lessonAst.program.body) {
        if (node.type === 'VariableDeclaration') {
            const decl = node.declarations.find(d => d.id?.name === 'renderMath');
            if (decl) renderMathInit = decl.init;
        }
    }
    assert.ok(renderMathInit, 'Expected renderMath in LessonPage.jsx');
    const actualRenderMath = new Script(`(${lessonSource.slice(renderMathInit.start, renderMathInit.end)})`).runInNewContext({ katex });

    for (const crafted of [
        '<p title="$a$" onmouseover="window.__xss=1$">Text $x^2$</p>',
        '<p title=">" onmouseover="window.__xss=2">$x^2$</p>',
    ]) {
        const clean = sanitize(actualRenderMath(crafted));
        assert.ok(clean.includes('class="katex"'));
        const parsed = new JSDOM(`<body>${clean}</body>`).window.document;
        for (const el of parsed.querySelectorAll('*')) {
            assert.equal(
                el.getAttributeNames().some(attr => attr.toLowerCase().startsWith('on')),
                false,
                `Found unexpected event attribute on <${el.tagName}> in: ${clean}`
            );
        }
    }

    const simpleAttr = sanitize(actualRenderMath('<p title="$a$" onmouseover="window.__xss=1$">Text $x^2$</p>'));
    assert.equal(simpleAttr.includes('onmouseover'), false);
    assert.equal(simpleAttr.includes('window.__xss'), false);
    assert.ok(simpleAttr.includes('title="$a$"'));
});

test('fails closed to escaped plain text when no DOM window is available and handles empty values', () => {
    const headlessSanitize = createRichHtmlSanitizer(null);
    assert.equal(headlessSanitize(''), '');
    assert.equal(headlessSanitize(null), '');
    assert.equal(headlessSanitize(undefined), '');
    const escaped = headlessSanitize('<img src=x onerror="alert(1)">');
    assert.equal(escaped, '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.equal(escaped.includes('<img'), false);
});

test('codebase invariant: every dangerouslySetInnerHTML in src/ passes through sanitizeRichHtml', () => {
    const srcRoot = fileURLToPath(new URL('../src', import.meta.url));
    const files = [];
    function walk(dir) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.(jsx?|tsx?)$/.test(entry.name)) files.push(full);
        }
    }
    walk(srcRoot);

    const sinksFound = [];
    for (const filePath of files) {
        const code = readFileSync(filePath, 'utf8');
        if (!code.includes('dangerouslySetInnerHTML')) continue;
        const rel = relative(srcRoot, filePath).replace(/\\/g, '/');
        const ast = parse(code, { sourceType: 'module', plugins: ['jsx'] });

        let importsSanitizer = false;
        function walkAst(node) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                node.forEach(walkAst);
                return;
            }
            if (
                node.type === 'ImportDeclaration' &&
                node.source.value.endsWith('/sanitizeHtml') &&
                node.specifiers.some(s => s.imported?.name === 'sanitizeRichHtml' && s.local?.name === 'sanitizeRichHtml')
            ) {
                importsSanitizer = true;
            }
            if (node.type === 'JSXAttribute' && node.name?.name === 'dangerouslySetInnerHTML') {
                sinksFound.push(rel);
                assert.equal(node.value?.type, 'JSXExpressionContainer', `${rel}: expected JSXExpressionContainer`);
                const expr = node.value.expression;
                assert.equal(expr?.type, 'ObjectExpression', `${rel}: expected {{ __html: ... }}`);
                const htmlProp = expr.properties.find(
                    p => p.type === 'ObjectProperty' && (p.key.name === '__html' || p.key.value === '__html')
                );
                assert.ok(htmlProp, `${rel}: missing __html property`);
                assert.equal(htmlProp.value?.type, 'CallExpression', `${rel}: __html must call sanitizeRichHtml(...)`);
                assert.equal(htmlProp.value.callee?.name, 'sanitizeRichHtml', `${rel}: __html must call sanitizeRichHtml(...)`);
            }
            for (const [key, value] of Object.entries(node)) {
                if (!['loc', 'comments', 'leadingComments', 'trailingComments', 'innerComments', 'tokens'].includes(key)) {
                    walkAst(value);
                }
            }
        }
        walkAst(ast);
        assert.ok(importsSanitizer, `${rel}: uses dangerouslySetInnerHTML without importing sanitizeRichHtml`);
    }

    assert.deepEqual(
        sinksFound.sort(),
        [
            'CourseBuilder/components/TiptapEditor.jsx',
            'CourseDetail.jsx',
            'LessonPage.jsx',
            'PythonEditor.jsx',
        ]
    );
});
