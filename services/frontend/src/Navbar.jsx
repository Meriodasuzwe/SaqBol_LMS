import { Link, useLocation } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import api from './api';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import {
    BookOpen, User, LogOut, ChevronDown,
    Sun, Moon, X, Settings,
    BarChart2, ShieldCheck, ClipboardList
} from 'lucide-react';
import NotificationBell from './NotificationBell';
import { getMediaUrl } from './utils/mediaUrl';
import { examReturnState } from './utils/examReturn';


function Navbar({ isLoggedIn, userRole, onLogout }) {
    const isAdmin   = userRole === 'admin';
    const location  = useLocation();

    const { t, i18n } = useTranslation();
    const learning = ({ru:'Обучение', kk:'Оқу', en:'Learning'})[(i18n.resolvedLanguage || i18n.language).split('-')[0]] || 'Обучение';
    const [theme, setTheme]           = useState(localStorage.getItem('theme') || 'light');
    const [user, setUser]             = useState(null);
    const [dropOpen, setDropOpen]     = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [scrolled, setScrolled]     = useState(false);
    
    const [langOpen, setLangOpen]     = useState(false); 
    const dropRef = useRef(null);
    const langRef = useRef(null);

    const isDark = theme === 'dark';
    
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
    }, [theme]);

    useEffect(() => {
        if (isLoggedIn) api.get('users/me/').then(r => setUser(r.data)).catch(() => {});
        else setUser(null);
    }, [isLoggedIn]);

    useEffect(() => {
        const fn = () => setScrolled(window.scrollY > 8);
        window.addEventListener('scroll', fn, { passive: true });
        return () => window.removeEventListener('scroll', fn);
    }, []);

    useEffect(() => {
        const fn = e => { 
            if (dropRef.current && !dropRef.current.contains(e.target)) setDropOpen(false); 
            if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false); 
        };
        document.addEventListener('mousedown', fn);
        return () => document.removeEventListener('mousedown', fn);
    }, []);

    useEffect(() => { setMobileOpen(false); setDropOpen(false); setLangOpen(false); }, [location.pathname]);

    const getAvatarUrl = getMediaUrl;

    const changeLanguage = (lng) => {
        i18n.changeLanguage(lng);
        localStorage.setItem('language', lng);
        setLangOpen(false);
    };

    // Active exams can save before releasing authentication. Other routes keep
    // the existing immediate logout behavior when nobody cancels this event.
    const requestLogout = () => {
        const event = new CustomEvent('saqbol:before-logout', {
            cancelable: true, detail: { proceed: onLogout },
        });
        if (window.dispatchEvent(event)) onLogout();
    };

    const isActive = path => location.pathname === path || location.pathname.startsWith(path + '/');

    const displayName = user?.first_name
        ? `${user.first_name} ${user.last_name || ''}`.trim()
        : user?.username || t('nav.user');
    const initials = displayName.split(' ').map(w => w[0]?.toUpperCase()).slice(0, 2).join('');

    const themeColors = {
        nav:      isDark ? 'rgba(30,30,35,0.97)'    : 'rgba(255,255,255,0.97)',
        border:   isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
        text:     isDark ? '#f1f5f9'                : '#0f172a',
        textMute: isDark ? '#94a3b8'                : '#64748b',
        hover:    isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)',
        panel:    isDark ? '#1e1e24'                : '#ffffff',
        panelBdr: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)',
        panelHdr: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
        itemHov:  isDark ? 'rgba(255,255,255,0.06)' : '#f8fafc',
        iconBg:   isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
        input:    isDark ? 'rgba(255,255,255,0.06)' : '#f8fafc',
        inputBdr: isDark ? 'rgba(255,255,255,0.1)'  : '#e2e8f0',
        divider:  isDark ? 'rgba(255,255,255,0.07)' : '#f1f5f9',
    };

    const NavLink = ({ to, icon, children }) => {
        const active = isActive(to);
        return (
            <Link to={to}
                style={{ color: active ? '#3b82f6' : themeColors.textMute, fontFamily: 'inherit' }}
                className="relative flex items-center gap-1.5 px-1 py-1.5 text-sm font-semibold transition-colors duration-150 group hover:opacity-100"
                onMouseEnter={e => { if (!active) e.currentTarget.style.color = themeColors.text; }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.color = themeColors.textMute; }}>
                {icon}
                {children}
                <span style={{
                    position: 'absolute', bottom: -1, left: 0, right: 0, height: 2,
                    borderRadius: 9, background: '#3b82f6',
                    transform: active ? 'scaleX(1)' : 'scaleX(0)',
                    opacity: active ? 1 : 0,
                    transition: 'transform 0.2s, opacity 0.2s',
                }} />
            </Link>
        );
    };

    const dropItems = [
        { to: '/profile',     icon: <User size={14} />,       label: t('nav.profile'),    show: true },
        { to: '/settings',    icon: <Settings size={14} />,   label: t('nav.settings'),   show: true },
        { to: '/admin',       icon: <ShieldCheck size={14} />, label: t('nav.moderation'), show: isAdmin },
        { to: '/admin/stats', icon: <BarChart2 size={14}/>,    label: t('nav.stats'),      show: isAdmin },
    ].filter(i => i.show);

    if (/^\/exams\/attempts\/[^/]+\/?$/.test(location.pathname)) return null;

    const mobileItems = [{ to: '/exams', icon: <ClipboardList size={15} />, label: t('nav.exams') }, ...dropItems];

    return (
        <>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
                @keyframes dropIn { from { opacity:0; transform:translateY(-6px) scale(0.97); } to { opacity:1; transform:none; } }
                .sq-drop  { animation: dropIn 0.15s cubic-bezier(0.16,1,0.3,1) both; }
                @keyframes slideD { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:none; } }
                .sq-slide { animation: slideD 0.2s cubic-bezier(0.16,1,0.3,1) both; }
            `}</style>

            <header style={{
                position: 'sticky', top: 0, zIndex: 40, width: '100%',
                background: themeColors.nav, borderBottom: `1px solid ${themeColors.border}`,
                boxShadow: scrolled ? (isDark ? '0 4px 20px rgba(0,0,0,0.4)' : '0 4px 20px rgba(0,0,0,0.06)') : 'none',
                backdropFilter: 'blur(16px)', fontFamily: "'Plus Jakarta Sans', sans-serif",
                transition: 'box-shadow 0.2s',
            }}>
                <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 2rem', height: 64, display: 'flex', alignItems: 'center', gap: 24 }}>

                    <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0 }}>
                        <div style={{ width: 32, height: 32, background: '#2563eb', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(37,99,235,0.35)' }}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5 4v16M18 4 9 12l9 8M19 12h1"/></svg>
                        </div>
                        <span style={{ fontWeight: 800, color: themeColors.text, fontSize: 15, letterSpacing: '-0.3px' }}>
                            Kaz<span style={{color:isDark ? '#83afff' : '#245ce4'}}>Magistr</span>
                        </span>
                    </Link>

                    {isLoggedIn && (
                        <nav style={{ alignItems: 'center', gap: 24, marginLeft: 8 }} className="hidden lg:flex">
                            <NavLink to="/courses" icon={<BookOpen size={14} style={{ opacity: 0.7 }} />}>{learning}</NavLink>
                            <NavLink to="/exams" icon={<ClipboardList size={14} style={{ opacity: 0.7 }} />}>{t('nav.exams')}</NavLink>
                        </nav>
                    )}

                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ position: 'relative' }} ref={langRef} className="hidden sm:block">
                            <button onClick={() => setLangOpen(o => !o)}
                                style={{ width: 36, height: 36, borderRadius: 10, border: 'none', cursor: 'pointer', background: langOpen ? themeColors.hover : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: themeColors.textMute, transition: 'background 0.15s', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}
                                onMouseEnter={e => e.currentTarget.style.background = themeColors.hover}
                                onMouseLeave={e => { if(!langOpen) e.currentTarget.style.background = 'transparent'; }}
                                title="Изменить язык">
                                {(i18n.language || 'ru').startsWith('kk') ? 'KZ' : (i18n.language || 'ru').slice(0, 2)}
                            </button>

                            {langOpen && (
                                <div className="sq-drop" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 140, background: themeColors.panel, border: `1px solid ${themeColors.panelBdr}`, borderRadius: 14, overflow: 'hidden', boxShadow: isDark ? '0 10px 40px rgba(0,0,0,0.5)' : '0 10px 40px rgba(0,0,0,0.1)', zIndex: 50, padding: 6 }}>
                                    {[
                                        { code: 'ru', label: 'Русский' },
                                        { code: 'kk', label: 'Қазақша' },
                                        { code: 'en', label: 'English' }
                                    ].map(lng => (
                                        <button key={lng.code} onClick={() => changeLanguage(lng.code)}
                                            style={{ width: '100%', padding: '8px 12px', border: 'none', background: i18n.language?.startsWith(lng.code) ? (isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff') : 'transparent', color: i18n.language?.startsWith(lng.code) ? '#3b82f6' : themeColors.text, borderRadius: 8, fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer', transition: 'background 0.1s' }}
                                            onMouseEnter={e => { if(!i18n.language?.startsWith(lng.code)) e.currentTarget.style.background = themeColors.itemHov }}
                                            onMouseLeave={e => { if(!i18n.language?.startsWith(lng.code)) e.currentTarget.style.background = 'transparent' }}>
                                            {lng.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {isLoggedIn && <NotificationBell isDark={isDark} t={themeColors} />}

                        <button onClick={() => setTheme(prev => prev === 'light' ? 'dark' : 'light')}
                            style={{ width: 36, height: 36, borderRadius: 10, border: 'none', cursor: 'pointer', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: themeColors.textMute, transition: 'background 0.15s' }}
                            onMouseEnter={e => e.currentTarget.style.background = themeColors.hover}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            title="Сменить тему">
                            {isDark ? <Sun size={16} /> : <Moon size={16} />}
                        </button>

                        {isLoggedIn ? (
                            <div className="hidden lg:block" style={{ position: 'relative' }} ref={dropRef}>
                                <button onClick={() => setDropOpen(o => !o)}
                                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px 6px 6px', borderRadius: 12, border: 'none', cursor: 'pointer', background: 'transparent', transition: 'background 0.15s' }}
                                    onMouseEnter={e => e.currentTarget.style.background = themeColors.hover}
                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                    <div style={{ width: 32, height: 32, borderRadius: 10, overflow: 'hidden', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `2px solid ${isDark ? 'rgba(255,255,255,0.1)' : '#fff'}`, boxShadow: '0 0 0 1px rgba(0,0,0,0.08)' }}>
                                        {user?.avatar
                                            ? <img src={getAvatarUrl(user.avatar)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                            : <span style={{ fontSize: 11, fontWeight: 800, color: '#2563eb' }}>{initials}</span>}
                                    </div>
                                    <div className="hidden md:block" style={{ textAlign: 'left' }}>
                                        <p style={{ fontSize: 12, fontWeight: 700, color: themeColors.text, lineHeight: 1.2, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</p>
                                        <p style={{ fontSize: 10, color: themeColors.textMute, fontWeight: 500, textTransform: 'capitalize' }}>{userRole || t('nav.studentRole')}</p>
                                    </div>
                                    <ChevronDown size={14} style={{ color: themeColors.textMute, transform: dropOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                </button>

                                {dropOpen && (
                                    <div className="sq-drop" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 260, background: themeColors.panel, border: `1px solid ${themeColors.panelBdr}`, borderRadius: 18, overflow: 'hidden', boxShadow: isDark ? '0 20px 60px rgba(0,0,0,0.6)' : '0 20px 60px rgba(0,0,0,0.12)', zIndex: 50 }}>
                                        <div style={{ padding: '16px', borderBottom: `1px solid ${themeColors.divider}`, background: themeColors.panelHdr }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                <div style={{ width: 40, height: 40, borderRadius: 12, overflow: 'hidden', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                    {user?.avatar
                                                        ? <img src={getAvatarUrl(user.avatar)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                        : <span style={{ fontSize: 13, fontWeight: 800, color: '#2563eb' }}>{initials}</span>}
                                                </div>
                                                <div style={{ minWidth: 0 }}>
                                                    <p style={{ fontSize: 13, fontWeight: 700, color: themeColors.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</p>
                                                    <p style={{ fontSize: 11, color: themeColors.textMute, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.email}</p>
                                                </div>
                                            </div>
                                        </div>

                                        <div style={{ padding: '6px' }}>
                                            {dropItems.map(item => (
                                                <Link key={item.to} to={item.to}
                                                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, textDecoration: 'none', color: themeColors.text, fontSize: 13, fontWeight: 500, transition: 'background 0.12s', background: isActive(item.to) ? (isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff') : 'transparent' }}
                                                    onMouseEnter={e => { if (!isActive(item.to)) e.currentTarget.style.background = themeColors.itemHov; }}
                                                    onMouseLeave={e => { if (!isActive(item.to)) e.currentTarget.style.background = 'transparent'; }}>
                                                    <div style={{ width: 28, height: 28, borderRadius: 8, background: themeColors.iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: themeColors.textMute, flexShrink: 0 }}>{item.icon}</div>
                                                    {item.label}
                                                </Link>
                                            ))}
                                        </div>

                                        <div style={{ padding: '6px', borderTop: `1px solid ${themeColors.divider}` }}>
                                            <button onClick={() => { setDropOpen(false); requestLogout(); }}
                                                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: 'none', cursor: 'pointer', background: 'transparent', color: '#ef4444', fontSize: 13, fontWeight: 500, transition: 'background 0.12s', textAlign: 'left' }}
                                                onMouseEnter={e => e.currentTarget.style.background = isDark ? 'rgba(239,68,68,0.1)' : '#fef2f2'}
                                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                <div style={{ width: 28, height: 28, borderRadius: 8, background: isDark ? 'rgba(239,68,68,0.1)' : '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444', flexShrink: 0 }}><LogOut size={14} /></div>
                                                {t('nav.logout')}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Link to="/login" state={examReturnState(location.state)} className="hidden sm:block"
                                    style={{ padding: '8px 16px', fontSize: 13, fontWeight: 600, color: themeColors.textMute, borderRadius: 10, textDecoration: 'none', transition: 'background 0.15s' }}
                                    onMouseEnter={e => { e.currentTarget.style.background = themeColors.hover; e.currentTarget.style.color = themeColors.text; }}
                                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = themeColors.textMute; }}>
                                    {t('nav.login')}
                                </Link>
                                <Link to="/register" state={examReturnState(location.state)}
                                    style={{ padding: '8px 18px', fontSize: 13, fontWeight: 700, background: '#2563eb', color: '#fff', borderRadius: 10, textDecoration: 'none', boxShadow: '0 4px 12px rgba(37,99,235,0.3)', transition: 'background 0.15s' }}
                                    onMouseEnter={e => e.currentTarget.style.background = '#1d4ed8'}
                                    onMouseLeave={e => e.currentTarget.style.background = '#2563eb'}>
                                    {t('nav.register')}
                                </Link>
                            </div>
                        )}

                        {isLoggedIn && (
                            <button onClick={() => setMobileOpen(o => !o)} className="lg:hidden"
                                style={{ width: 36, height: 36, borderRadius: 10, border: 'none', cursor: 'pointer', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                                {[0,1,2].map(i => (
                                    <span key={i} style={{ display: 'block', width: 16, height: 2, background: themeColors.textMute, borderRadius: 2, transition: 'all 0.2s',
                                        transform: mobileOpen ? (i === 0 ? 'rotate(45deg) translate(5px,5px)' : i === 2 ? 'rotate(-45deg) translate(5px,-5px)' : 'scaleX(0)') : 'none',
                                        opacity: mobileOpen && i === 1 ? 0 : 1 }} />
                                ))}
                            </button>
                        )}
                    </div>
                </div>

                {mobileOpen && isLoggedIn && (
                    <div className="sq-slide lg:hidden" style={{ borderTop: `1px solid ${themeColors.border}`, background: themeColors.nav, padding: '8px 20px 16px' }}>
                        
                        <div style={{ display: 'flex', gap: 8, padding: '12px 14px', marginBottom: 8, borderBottom: `1px solid ${themeColors.divider}` }}>
                             {[ { c: 'ru', l: 'RU' }, { c: 'kk', l: 'KZ' }, { c: 'en', l: 'EN' } ].map(lng => (
                                <button key={lng.c} onClick={() => { changeLanguage(lng.c); setMobileOpen(false); }}
                                    style={{ flex: 1, padding: '8px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: i18n.language?.startsWith(lng.c) ? (isDark ? 'rgba(59,130,246,0.15)' : '#eff6ff') : themeColors.iconBg, color: i18n.language?.startsWith(lng.c) ? '#3b82f6' : themeColors.textMute }}>
                                    {lng.l}
                                </button>
                             ))}
                        </div>

                        <Link to="/courses"
                            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 12, textDecoration: 'none', marginBottom: 2, fontSize: 13, fontWeight: 600, color: isActive('/courses') ? '#3b82f6' : themeColors.text, background: isActive('/courses') ? (isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff') : 'transparent', transition: 'background 0.15s' }}
                            onMouseEnter={e => { if (!isActive('/courses')) e.currentTarget.style.background = themeColors.hover; }}
                            onMouseLeave={e => { if (!isActive('/courses')) e.currentTarget.style.background = 'transparent'; }}>
                            <BookOpen size={15} style={{ opacity: 0.7 }} />{learning}
                        </Link>

                        {mobileItems.map(item => (
                            <Link key={item.to} to={item.to}
                                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 12, textDecoration: 'none', marginBottom: 2, fontSize: 13, fontWeight: 600, color: isActive(item.to) ? '#3b82f6' : themeColors.text, background: isActive(item.to) ? (isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff') : 'transparent', transition: 'background 0.15s' }}
                                onMouseEnter={e => { if (!isActive(item.to)) e.currentTarget.style.background = themeColors.hover; }}
                                onMouseLeave={e => { if (!isActive(item.to)) e.currentTarget.style.background = 'transparent'; }}>
                                {item.icon}{item.label}
                            </Link>
                        ))}

                        <div style={{ borderTop: `1px solid ${themeColors.divider}`, marginTop: 8, paddingTop: 8 }}>
                            <button onClick={requestLogout} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 12, border: 'none', cursor: 'pointer', background: 'transparent', color: '#ef4444', fontSize: 13, fontWeight: 600 }}>
                                <LogOut size={15} /> {t('nav.logout')}
                            </button>
                        </div>
                    </div>
                )}
            </header>
        </>
    );
}

export default Navbar;
