import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { transformSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as jsx from 'react/jsx-runtime';
import * as router from 'react-router-dom';
import * as preparation from '../src/learning/preparation.js';
import * as stats from '../src/grants/stats.js';
import * as icons from 'lucide-react';
import { examReturnState } from '../src/utils/examReturn.js';

const attempt = '/exams/attempts/00000000-0000-4000-8000-000000000001';
const review = attempt + '/review?section=second_subject&question=38';

test('auth passes only exam routes and never copies verification details', () => {
  for (const path of ['/exams', '/exams?configuration=m094_profile_kk_v1', attempt, attempt+'/result', review]) {
    assert.deepEqual(examReturnState({examReturn:path, email:'test@example.test'}), {examReturn:path});
  }
  for (const path of [undefined, {}, '//example.test', 'https://example.test', '/exams/../admin', '/exams-other', '/login']) {
    assert.equal(examReturnState({examReturn:path}), undefined);
  }
});

// Run the app's actual route guards and login form without mounting unrelated pages or external widgets.
function load(name, win) {
  const source = readFileSync(new URL('../src/' + name + '.jsx', import.meta.url), 'utf8');
  const {code} = transformSync(source, {loader:'jsx',format:'cjs',jsx:'automatic'});
  const module = {exports:{}};
  const modules = {
    react: React, 'react/jsx-runtime': jsx, 'react-router-dom': router,
    'react-i18next': {useTranslation: () => ({t: key => key, i18n:{language:'ru'}})},
    'react-toastify': {toast:{success() {}}, ToastContainer: () => null},
    '@react-oauth/google': {GoogleOAuthProvider: ({children}) => children, useGoogleLogin: () => () => {}},
    'lucide-react': icons, './preparation': preparation, '../grants/stats': stats,
    '../api': win.prepApi,
    './utils/examReturn': {examReturnState},
    './api': {
      post: async path => { assert.equal(path, 'users/login/'); return {data:{access:crypto.randomUUID(),refresh:crypto.randomUUID()}}; },
      get: async path => { assert.equal(path, 'users/me/'); return {data:{role:'student',id:7}}; },
    },
  };
  new Script(code).runInNewContext({
    module, AbortController, window:win, document:win.document, localStorage:win.localStorage,
    require: id => id === './learning/Welcome' ? load('learning/Welcome',win)
      : id === './PreparationForm' ? load('learning/PreparationForm',win)
      : id === './Login' ? load('Login',win) : modules[id] ?? (() => null),
  });
  return module.exports;
}

const grantGoal = {program:'M094', format:'scientific', total:120};
test('grant drafts only carry a valid programme, track and target through authentication', () => {
  assert.deepEqual(examReturnState({grantGoal:{...grantGoal, extra:true},email:'private'}), {grantGoal});
  for (const change of [{program:'bad'},{format:'profile'},{format:'other'},{total:151},{total:0},{total:1.2}]) {
    assert.equal(examReturnState({grantGoal:{...grantGoal,...change}}), undefined);
  }
  assert.deepEqual(examReturnState({grantGoal,examReturn:review}), {examReturn:review});
});

for (const [entry, destination, intent, scenario] of [
  ['/login','/settings?tab=preparation',{grantGoal}],
  ['/login','/welcome',null,'profile'], ['/login','/welcome',null,'scientific'],
  ['/login','/welcome',null,'skip'], ['/login','/welcome',null,'stats'],
  ['/login','/',null,'existing'],  ['/exams','/exams'], [review,review]]) {
  test('successful login returns to ' + destination + ' ' + (scenario || ''), async () => {
    const dom = new JSDOM('<div id="app"></div>', {url:'https://synthetic.test'+entry});
    if (intent) dom.window.history.replaceState({usr:intent},'',entry);
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.scrollTo = () => {};
    const writes = [];
    let failOnce = scenario==='scientific';
    const path = 'courses/preparation/?goals=1';
    const preference = scenario==='existing' ? {program_code:'M094',language:'ru'} : null;
    window.prepApi = {
      get: async url => {
        if (url==='analytics/grants/') return {data:{programs:[]}};
        assert.equal(url,path);
        return {data:{preference,programs:[{code:'M094',title:'IT'}, {code:'M057',title:'Ling',tracks:['scientific']}]}};
      },
      put: async (url,body) => {
        assert.equal(url,path);
        if (failOnce) {
          failOnce = false;
          throw new Error('offline');
        }
        writes.push(JSON.parse(JSON.stringify(body)));
      },
    };
    const root = createRoot(document.getElementById('app'));
    try {
      const App = load('App', dom.window).default;
      await act(async () => root.render(React.createElement(App)));
      assert.equal(window.location.pathname, '/login');
      await act(async () => document.querySelector('form').dispatchEvent(
        new window.Event('submit',{bubbles:true,cancelable:true})
      ));
      assert.equal(window.location.pathname + window.location.search, destination);
      if (intent) assert.deepEqual(window.history.state.usr, intent);
      const click = selector => act(async () => document.querySelector(selector).click());
      const next = () => click('.kw-primary');
      if (scenario==='skip') {
        await click('.km-welcome header button');
        assert.equal(window.location.pathname,'/');
        assert.equal(window.localStorage.getItem('km:welcome:skip:7'),'1');
        assert.equal(writes.length,0);
      } else if (destination==='/welcome') {
        assert.ok(document.querySelector('.kw-primary').disabled);
        const profile = scenario==='profile';
        await click(profile ? '.kw-grid button:last-child' : '.kw-grid button');
        await next();
        assert.equal(document.querySelectorAll('.kw-list button').length,profile ? 1 : 2);
        await click(scenario==='stats' ? '.kw-list button:last-child' : '.kw-list button');
        await next();
        await click('.kw-grid button:last-child');
        await next();
        assert.equal(document.querySelector('input[type=range]').max,profile ? '70':'150');
        assert.equal(writes.length,0);
        if (profile) await click('.kw-later');
        else {
          await click('.kw-presets button:nth-child(2)');
          if (scenario==='scientific') {
            await click('footer button:first-child');
            assert.equal(document.querySelector('[aria-pressed=true]').textContent,'Русский');
            await next();
            await next();
            assert.ok(document.querySelector('[role=alert]'));
            assert.equal(document.querySelector('input[type=range]').value,'120');
          }
          await next();
        }
        assert.deepEqual(writes,[{program_code:scenario==='stats'?'M057':'M094',language:'ru',
          goal:profile ? null : {format:'scientific',total:120}}]);
        await next();
        assert.equal(window.location.pathname+window.location.search,
          scenario==='stats'?'/grants?program=M057&track=scientific':'/');
      }
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      delete globalThis.window;
      delete globalThis.document;
      delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    }
  });
}
