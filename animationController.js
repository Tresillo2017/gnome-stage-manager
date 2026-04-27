import Clutter from 'gi://Clutter';

export const SWAP_DURATION = 400;
export const HOVER_DURATION = 120;
export const FOCUS_RING_DURATION = 150;
export const CROSSFADE_DURATION = 200;
export const STAGGER_PER_WINDOW = 30;

export const SWAP_MODE = Clutter.AnimationMode.EASE_OUT_EXPO;
export const HOVER_MODE = Clutter.AnimationMode.EASE_OUT_QUAD;
export const FOCUS_RING_MODE = Clutter.AnimationMode.EASE_OUT_QUAD;

export class AnimationController {
    animateOut(actors, stripX, stripY, onComplete) {
        let remaining = actors.length;
        if (remaining === 0) { onComplete?.(); return; }

        for (const actor of actors) {
            actor.ease({
                x: stripX,
                y: stripY,
                scale_x: 0.18,
                scale_y: 0.18,
                duration: SWAP_DURATION,
                mode: SWAP_MODE,
                onComplete: () => {
                    remaining--;
                    if (remaining === 0) onComplete?.();
                },
            });
        }
    }

    animateIn(entries, fromX, fromY, onComplete) {
        let remaining = entries.length;
        if (remaining === 0) { onComplete?.(); return; }

        entries.forEach(({ actor, targetX, targetY }, i) => {
            actor.set_position(fromX, fromY);
            actor.set_scale(0.18, 0.18);
            actor.show();

            actor.ease({
                x: targetX,
                y: targetY,
                scale_x: 1.0,
                scale_y: 1.0,
                duration: SWAP_DURATION,
                delay: i * STAGGER_PER_WINDOW,
                mode: SWAP_MODE,
                onComplete: () => {
                    remaining--;
                    if (remaining === 0) onComplete?.();
                },
            });
        });
    }

    animateThumbnailHoverIn(actor) {
        actor.ease({ scale_x: 1.06, scale_y: 1.06, duration: HOVER_DURATION, mode: HOVER_MODE });
    }

    animateThumbnailHoverOut(actor) {
        actor.ease({ scale_x: 1.0, scale_y: 1.0, duration: HOVER_DURATION, mode: HOVER_MODE });
    }

    animateFocusRingIn(actor) {
        actor.ease({ opacity: 255, duration: FOCUS_RING_DURATION, mode: FOCUS_RING_MODE });
    }

    animateFocusRingOut(actor) {
        actor.ease({ opacity: 0, duration: FOCUS_RING_DURATION, mode: FOCUS_RING_MODE });
    }

    animateCrossfade(actor, onComplete) {
        actor.ease({
            opacity: 0,
            duration: CROSSFADE_DURATION / 2,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                onComplete?.();
                if (!actor.is_finalized())
                    actor.ease({ opacity: 255, duration: CROSSFADE_DURATION / 2, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
            },
        });
    }
}
