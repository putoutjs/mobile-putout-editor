import {useState, useEffect} from 'react';

/**
 * The bottom edge of the area that is not covered by the keyboard.
 * `innerHeight` can't be used: on iOS it may shrink together with the keyboard.
 */
export function useVisibleBottom() {
    const [bottom, setBottom] = useState(null);
    
    useEffect(() => {
        const {visualViewport} = globalThis;
        
        if (!visualViewport)
            return;
        
        const update = () => setBottom(visualViewport.offsetTop + visualViewport.height);
        
        update();
        visualViewport.addEventListener('resize', update);
        visualViewport.addEventListener('scroll', update);
        
        return () => {
            visualViewport.removeEventListener('resize', update);
            visualViewport.removeEventListener('scroll', update);
        };
    }, []);
    
    return bottom;
}
