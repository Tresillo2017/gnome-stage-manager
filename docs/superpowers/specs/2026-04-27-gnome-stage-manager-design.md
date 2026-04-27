# GNOME Stage Manager — Design Spec
**Date:** 2026-04-27
**Target:** GNOME Shell 45–50 (ES module extension format)

---

## Summary

A GNOME Shell extension that replicates macOS Stage Manager 1:1 — side strip, window groups, full-fidelity swap animations, and disk-persisted group state. Primary monitor only. Left edge strip, always visible.

---

## Architecture Overview

```
gnome-stage-manager/
├── extension.js              # Entry point, wires everything together
├── stageManager.js           # Core orchestrator — owns enable/disable lifecycle
├── groupManager.js           # Window group state, persistence, serialization
├── stripActor.js             # Left-edge Clutter actor (thumbnails, strip UI)
├── animationController.js    # All Clutter easing, spring curves, timing constants
├── workspaceLayoutPatch.js   # Isolated monkey-patch for 120px left margin
├── prefs.js                  # Minimal settings UI
├── schemas/
│   └── org.gnome.shell.extensions.stage-manager.gschema.xml
└── metadata.json
```

**Data flow:**
1. `extension.js` instantiates `StageManager` on enable
2. `StageManager` creates `GroupManager` (loads persisted state from disk) and `StripActor` (injects into Shell stage)
3. User clicks group thumbnail → `StripActor` fires event → `StageManager` calls `GroupManager.switchToGroup()` → `AnimationController` runs swap transition
4. Windows open/close → `StageManager` listens to `global.display` signals → updates `GroupManager` → `StripActor` re-renders thumbnails
5. Every group state change → `GroupManager` auto-serializes to `~/.local/share/gnome-stage-manager/groups.json`

---

## The Strip Actor

**Structure:** A `Clutter.Actor` added to `global.stage` above the desktop wallpaper but below `Main.layoutManager.uiGroup`, anchored to the left edge of the primary monitor.

**Layout:**
- Width: **120px** fixed
- Full monitor height, thumbnails vertically centered
- Each group thumbnail: **100×80px**, 12px border-radius rounded rect
- 2px gap between windows within a group thumbnail; 8px gap between groups
- Active group is **not shown** in the strip — it occupies the main stage (exact macOS behavior)
- Inactive group thumbnails are live `Meta.WindowActor` composites, stacked with slight vertical offset to show depth

**Interaction:**
- Click thumbnail → group swap animation
- Drag window to strip → create new group or add to existing (with drop highlight)
- Right-click thumbnail → context menu: "Dissolve group", "Move window here"

**Rendering:**
- Live window thumbnails via scaled `Meta.WindowActor` Clutter transforms (same technique as the overview)
- Strip repaints on `window-created`, `window-destroyed`, and `focus-window` signals

---

## Animations (Full Fidelity)

All curves reverse-engineered from macOS Stage Manager frame analysis.

### Swap Transition
1. Active windows slide **right and shrink** toward the strip position of the incoming group — 400ms, cubic-bezier `0.32, 0.72, 0, 1`
2. Simultaneously, incoming group thumbnail **expands and slides left** from strip into main stage — same 400ms curve
3. Motions are perfectly synchronized — feel like a single "exchange"
4. Scale: outgoing `1.0 → ~0.18`; incoming `~0.18 → 1.0`
5. Incoming windows **fan out** to last known positions with 30ms stagger per window

### Thumbnail Hover
- Scale `1.0 → 1.06` over 120ms, ease-out quad
- Drop shadow intensifies

### Focus Ring
- Active group: 2px white border + `0.15` opacity background tint on strip area
- Animates in at 150ms ease-out on group switch

### Window Added to Group
- Strip thumbnail cross-dissolves and repaints over 200ms

### Implementation
All animations go through `AnimationController`, which wraps `actor.ease()`. Timing constants are named exports (`SWAP_DURATION`, `SWAP_CURVE`, etc.). Cubic bezier snap feel approximated with `Clutter.AnimationMode.EASE_OUT_EXPO`; two-phase swap uses `Clutter.KeyframeTransition`.

---

## Group Manager & Persistence

### Group Data Model
```js
{
  id: "uuid-v4",
  workspaceIndex: number,           // scopes group to a specific workspace
  windowIds: [Meta.Window.get_stable_sequence(), ...],
  thumbnailLayout: { x, y, width, height },
  createdAt: timestamp
}
```

### GroupManager API
- `switchToGroup(groupId)` — moves current windows to strip, brings target to stage
- `addWindowToGroup(window, groupId)` — assigns window, triggers strip repaint
- `removeWindowFromGroup(window)` — handles close/move, auto-dissolves empty groups
- `createGroup(windows[])` — UUID generation, initial layout snapshot
- `getActiveGroup()` — returns group currently on main stage
- `serialize()` / `deserialize()` — JSON round-trip, called on every mutation

### Persistence
- **Path:** `~/.local/share/gnome-stage-manager/groups.json`
- Written synchronously via `Gio.File` on every group mutation (file stays <2KB)
- On enable: file loaded, orphaned window IDs silently pruned
- On disable: state flushed one final time

### Edge Cases
- Window closed in inactive group → pruned; group dissolves if empty
- New window opened → added to active group automatically (matches macOS default)
- Session restore with stale window IDs → graceful degradation to empty state

---

## Extension Lifecycle & GNOME Integration

### enable()
- Instantiates `GroupManager`, `StripActor`, `AnimationController`
- Connects all signals
- Injects strip actor into `global.stage`
- Applies `WorkspaceLayout` patch (120px left margin on primary monitor)

### disable()
- Disconnects all signals
- Removes strip actor from stage
- Restores `WorkspaceLayout` margin
- Flushes group state to disk
- No side effects left behind

### Signal Connections
| Signal | Handler |
|--------|---------|
| `global.display::window-created` | Assign to active group |
| `global.display::window-destroyed` | Prune from groups |
| `global.display::notify::focus-window` | Update focus ring |
| `global.workspace-manager::active-workspace-changed` | Scope groups per workspace |

### WorkspaceLayout Patch
- Monkey-patches `WorkspaceLayout._layoutWindows` to offset usable rect by 120px from left on primary monitor
- Isolated in `workspaceLayoutPatch.js` — easy to update when shell internals change

### Prefs
- Single GSettings key: `enabled` (boolean)
- `prefs.js` renders one toggle: "Enable Stage Manager"

### metadata.json
```json
{
  "uuid": "stage-manager@gnome-extensions",
  "name": "Stage Manager",
  "description": "macOS Stage Manager for GNOME Shell",
  "shell-version": ["45", "46", "47", "48", "50"],
  "settings-schema": "org.gnome.shell.extensions.stage-manager",
  "url": ""
}
```

---

## Constraints & Risks

| Risk | Mitigation |
|------|-----------|
| `WorkspaceLayout` internals change in GNOME updates | Isolated patch file; clear update surface |
| Live window thumbnails expensive at 60fps | Only repaint on signal, not on every frame; thumbnails are Clutter transforms (GPU-accelerated) |
| Clutter can't reproduce exact macOS spring physics | `KeyframeTransition` gives fine-grained control; close enough with tuned curves |
| Extension breaks on GNOME minor update | `shell-version` array kept wide; brittle patches isolated |
