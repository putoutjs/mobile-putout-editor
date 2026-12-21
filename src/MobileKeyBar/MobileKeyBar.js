import './MobileKeyBar.css';
import {useState, useEffect} from 'react';
import {
    Compartment,
    Prec,
    StateEffect,
} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {useVisibleBottom} from './useVisibleBottom.js';

const KEYS = [
    ['esc', 'Escape', 'esc'],
    ['tab', 'Tab', 'tab'],
    ['ctrl', 'ctrlKey', 'ctrl'],
    ['alt', 'altKey', 'alt'],
    ['left', 'ArrowLeft', '◀\uFE0E'],
    ['up', 'ArrowUp', '▲\uFE0E'],
    ['down', 'ArrowDown', '▼\uFE0E'],
    ['right', 'ArrowRight', '▶\uFE0E'],
];

const NONE = {
    ctrlKey: false,
    altKey: false,
};

const keepFocus = (event) => event.preventDefault();

const toStyle = (visibleBottom) => visibleBottom === null ? {
    bottom: 0,
} : {
    top: visibleBottom,
    transform: 'translateY(-100%)',
};

const sendKey = (view, key, modifiers) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...modifiers,
}));

const findEditor = (target) => {
    const element = target.closest('.cm-editor');
    
    if (!element)
        return null;
    
    const view = EditorView.findFromDOM(element);
    
    return view.state.readOnly ? null : view;
};

function Bar() {
    const [view, setView] = useState(null);
    const [armed, setArmed] = useState(NONE);
    const visibleBottom = useVisibleBottom();
    const isArmed = armed.ctrlKey || armed.altKey;
    
    const send = (key) => {
        setArmed(NONE);
        sendKey(view, key, armed);
    };
    
    useEffect(() => {
        const onFocusIn = ({target}) => setView(findEditor(target));
        const onFocusOut = () => setView(null);
        
        document.addEventListener('focusin', onFocusIn);
        document.addEventListener('focusout', onFocusOut);
        
        return () => {
            document.removeEventListener('focusin', onFocusIn);
            document.removeEventListener('focusout', onFocusOut);
        };
    }, []);
    
    // added only while armed: `@uiw/react-codemirror` drops appended config when it reconfigures
    useEffect(() => {
        if (!view || !isArmed)
            return;
        
        const compartment = new Compartment();
        
        const combine = (text) => {
            setArmed(NONE);
            sendKey(view, text, armed);
        };
        
        const onKeyDown = (event) => {
            if (event.ctrlKey || event.altKey || event.key.length !== 1)
                return;
            
            event.preventDefault();
            event.stopPropagation();
            combine(event.key);
        };
        
        // a soft keyboard on Android sends no usable `keydown`, only text
        const onText = (_view, _from, _to, text) => {
            if (text.length !== 1)
                return false;
            
            combine(text);
            
            return true;
        };
        
        view.dispatch({
            effects: StateEffect.appendConfig.of(compartment.of(Prec.highest(EditorView.inputHandler.of(onText)))),
        });
        view.dom.addEventListener('keydown', onKeyDown, true);
        
        return () => {
            view.dom.removeEventListener('keydown', onKeyDown, true);
            view.dispatch({
                effects: compartment.reconfigure([]),
            });
        };
    }, [view, armed, isArmed]);
    
    if (!view)
        return null;
    
    const toButton = ([name, key, label]) => {
        const isModifier = key in NONE;
        const onClick = () => isModifier
            ? setArmed({
                ...armed,
                [key]: !armed[key],
            })
            : send(key);
        
        return (
            <button key={name} type="button" tabIndex={-1} aria-label={name} aria-pressed={isModifier ? armed[key] : undefined} onClick={onClick}>
                {label}
            </button>
        );
    };
    
    return (
        <div
            className="mobile-key-bar"
            role="toolbar"
            aria-label="Editor keys"
            style={toStyle(visibleBottom)}
            onPointerDown={keepFocus}
            onMouseDown={keepFocus}
        >
            {KEYS.map(toButton)}
        </div>
    );
}

export function MobileKeyBar() {
    const [isTouch] = useState(() => globalThis.matchMedia('(pointer: coarse)').matches);
    
    if (!isTouch)
        return null;
    
    return (
        <Bar/>
    );
}
