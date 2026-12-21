import {test} from 'supertape';
import CodeMirror from '@uiw/react-codemirror';
import {vim} from '@replit/codemirror-vim';
import {EditorView} from '@codemirror/view';
import {
    render,
    screen,
    cleanup,
    act,
    fireEvent,
} from '@testing-library/react';
import {MobileKeyBar} from './MobileKeyBar.js';
import {withAsyncSelectionChange} from '../../test/dom.js';

const stub = (name, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    
    Object.defineProperty(globalThis, name, {
        configurable: true,
        writable: true,
        value,
    });
    
    return () => {
        if (descriptor) {
            Object.defineProperty(globalThis, name, descriptor);
            return;
        }
        
        Reflect.deleteProperty(globalThis, name);
    };
};

const mount = (overrides = {}) => {
    const {
        touch = true,
        readOnly = false,
        isVim = false,
        value = 'abc\ndef',
    } = overrides;
    
    const {matchMedia} = globalThis;
    
    const coarse = {
        matches: touch,
    };
    
    const restore = stub('matchMedia', (query) => query === '(pointer: coarse)' ? coarse : matchMedia.call(globalThis, query));
    
    const {container} = render(
        <div>
            <CodeMirror value={value} readOnly={readOnly} extensions={[isVim && vim()].filter(Boolean)}/>
            <MobileKeyBar/>
        </div>,
    );
    
    const view = EditorView.findFromDOM(container.querySelector('.cm-editor'));
    
    return {
        view,
        unmount() {
            cleanup();
            restore();
        },
    };
};

const run = (fn) => act(() => withAsyncSelectionChange(fn));
const focus = (view) => run(() => fireEvent.focusIn(view.contentDOM));

const press = (name) => run(() => fireEvent.click(screen.getByRole('button', {
    name,
})));

const keydown = (view, key) => run(() => fireEvent.keyDown(view.contentDOM, {
    key,
}));

const type = (view, text) => run(() => {
    const {head} = view.state.selection.main;
    const insert = () => view.state.update({
        changes: {
            from: head,
            insert: text,
        },
    });
    
    const handled = view.state
        .facet(EditorView.inputHandler)
        .some((handler) => handler(view, head, head, text, insert));
    
    if (!handled)
        view.dispatch(insert());
});

const hasBar = () => Boolean(screen.queryByRole('toolbar'));

const scenarios = [
    [
        'shown when an editor is focused on a touch device', {}, true,
    ],
    ['hidden with a mouse', {
        touch: false,
    }, false],
    ['hidden in a read only editor', {
        readOnly: true,
    }, false],
];

for (const [name, options, expected] of scenarios) {
    test(`MobileKeyBar: ${name}`, async (t) => {
        const {view, unmount} = mount(options);
        await focus(view);
        const result = hasBar();
        
        unmount();
        
        t.equal(result, expected);
        t.end();
    });
}

test('MobileKeyBar: hidden after blur', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    await run(() => fireEvent.focusOut(view.contentDOM));
    const result = hasBar();
    
    unmount();
    
    t.notOk(result);
    t.end();
});

test('MobileKeyBar: ignores focus outside of editors', async (t) => {
    const {unmount} = mount();
    await run(() => fireEvent.focusIn(document.body));
    const result = hasBar();
    
    unmount();
    
    t.notOk(result);
    t.end();
});

test('MobileKeyBar: pointerdown does not steal focus', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    const result = fireEvent.pointerDown(screen.getByRole('toolbar'));
    
    unmount();
    
    t.notOk(result, 'default prevented');
    t.end();
});

test('MobileKeyBar: esc: reaches window, where the app turns vim on', async (t) => {
    const keys = [];
    const listener = ({key}) => keys.push(key);
    const {view, unmount} = mount();
    
    await focus(view);
    globalThis.addEventListener('keydown', listener);
    await press('esc');
    globalThis.removeEventListener('keydown', listener);
    unmount();
    
    const result = keys;
    const expected = ['Escape'];
    
    t.deepEqual(result, expected);
    t.end();
});

test('MobileKeyBar: tab: indents', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    await press('tab');
    const result = view.state.doc.toString();
    
    unmount();
    
    t.equal(result, '  abc\ndef');
    t.end();
});

test('MobileKeyBar: right: moves cursor', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    await press('right');
    const result = view.state.selection.main.head;
    
    unmount();
    
    t.equal(result, 1);
    t.end();
});

for (const [name, arrow] of [
    ['left', '◀'],
    ['up', '▲'],
    ['down', '▼'],
    ['right', '▶'],
]) {
    test(`MobileKeyBar: ${name}: is drawn as text, not as emoji`, async (t) => {
        const {view, unmount} = mount();
        await focus(view);
        const result = screen.getByRole('button', {
            name,
        }).textContent;
        
        unmount();
        
        t.equal(result, `${arrow}\uFE0E`);
        t.end();
    });
}

for (const name of ['ctrl', 'alt']) {
    test(`MobileKeyBar: ${name}: toggles`, async (t) => {
        const {view, unmount} = mount();
        await focus(view);
        await press(name);
        await press(name);
        const result = screen
            .getByRole('button', {
                name,
            })
            .getAttribute('aria-pressed');
        
        unmount();
        
        t.equal(result, 'false');
        t.end();
    });
}

for (const [name, send] of [
    ['hardware keydown', keydown],
    ['soft keyboard text', type],
]) {
    test(`MobileKeyBar: ctrl: ${name}: is combined with ctrl`, async (t) => {
        const {view, unmount} = mount({
            isVim: true,
            value: '5',
        });
        
        await focus(view);
        await press('ctrl');
        await send(view, 'x');
        const result = view.state.doc.toString();
        
        unmount();
        
        t.equal(result, '4');
        t.end();
    });
}

test('MobileKeyBar: without modifier text is typed as is', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    await keydown(view, 'x');
    await type(view, 'z');
    const result = view.state.doc.toString();
    
    unmount();
    
    t.equal(result, 'zabc\ndef');
    t.end();
});

test('MobileKeyBar: stays above the iOS keyboard, when innerHeight shrinks with it', async (t) => {
    const viewport = Object.assign(new EventTarget(), {
        height: 500,
        offsetTop: 0,
    });
    const restoreViewport = stub('visualViewport', viewport);
    const restoreHeight = stub('innerHeight', 500);
    const {view, unmount} = mount();
    
    await focus(view);
    await run(() => {
        viewport.offsetTop = 20;
        viewport.dispatchEvent(new Event('scroll'));
    });
    const result = screen.getByRole('toolbar').style.top;
    
    unmount();
    restoreViewport();
    restoreHeight();
    
    t.equal(result, '520px', 'bottom edge of the visible area');
    t.end();
});

test('MobileKeyBar: works without visualViewport', async (t) => {
    const restore = stub('visualViewport', null);
    const {view, unmount} = mount();
    
    await focus(view);
    const result = screen.getByRole('toolbar').style.bottom;
    
    unmount();
    restore();
    
    t.equal(result, '0px');
    t.end();
});

test('MobileKeyBar: ctrl: pasted text is not combined', async (t) => {
    const {view, unmount} = mount();
    await focus(view);
    await press('ctrl');
    await type(view, 'xy');
    const result = view.state.doc.toString();
    
    unmount();
    
    t.equal(result, 'xyabc\ndef');
    t.end();
});
