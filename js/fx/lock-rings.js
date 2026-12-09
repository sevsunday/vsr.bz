/* Screen-space lock rings, shared by the Weapons Lab range and the Game
 * Explorer HUD. `markers` come from the shared sim's hud.markers
 * (js/fx/weapon-sim.js lockMarkers: radius in px, ARGB colour, alpha);
 * (x, y) is the target's hp_com projected into `box` (the engine centres
 * the ring there, 005661EC). An empty list or a null point clears the box. */
export function paintLockRings(box, markers, x, y, className) {
    if (!box) return;
    const list = markers || [];
    if (!list.length || x == null || y == null) {
        if (box.children.length) box.replaceChildren();
        return;
    }
    while (box.children.length < list.length) {
        const ring = document.createElement('div');
        ring.className = className;
        box.appendChild(ring);
    }
    while (box.children.length > list.length) box.lastChild.remove();
    list.forEach((m, i) => {
        const ring = box.children[i];
        const d = Math.max(2, m.radius * 2);
        ring.style.left = x + 'px';
        ring.style.top = y + 'px';
        ring.style.width = d + 'px';
        ring.style.height = d + 'px';
        ring.style.borderColor = m.color;
        ring.style.opacity = String(m.alpha == null ? 1 : m.alpha);
    });
}
