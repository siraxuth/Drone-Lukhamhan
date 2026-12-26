export function createTheme(Blockly: typeof import('blockly'), host: HTMLElement) {
  const styles = getComputedStyle(host);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const base = Blockly.Themes.Zelos;
  return Blockly.Theme.defineTheme('drone-simulator', {
    base,
    name: 'drone-simulator',
    startHats: false,
    componentStyles: {
      workspaceBackgroundColour: token('--canvas', '#f4f5f6'),
      toolboxBackgroundColour: token('--surface-2', '#eef0f2'),
      toolboxForegroundColour: token('--foreground', '#202124'),
      flyoutBackgroundColour: token('--surface', '#fff'),
      flyoutForegroundColour: token('--foreground', '#202124'),
      scrollbarColour: token('--muted-foreground', '#777'),
      insertionMarkerColour: token('--brand-blue', '#2878d0'),
      insertionMarkerOpacity: 0.25,
      scrollbarOpacity: 0.45,
      cursorColour: token('--brand-blue', '#2878d0'),
    },
    fontStyle: { family: styles.fontFamily || 'sans-serif', weight: '600', size: 12 },
  });
}

// The host owns gestures only while the pointer is over the workspace.
export function blockGestures(host: HTMLElement, workspace: import('blockly').WorkspaceSvg) {
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = workspace.getParentSvg().getBoundingClientRect();
    workspace.zoom(e.clientX - rect.left, e.clientY - rect.top, Math.max(-1, Math.min(1, -e.deltaY / 50)));
  };
  const prevent = (event: Event) => event.preventDefault();
  const touch = (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  };
  host.addEventListener('wheel', wheel, { capture: true, passive: false });
  host.addEventListener('touchmove', touch, { passive: false });
  host.addEventListener('gesturestart', prevent, { passive: false });
  host.addEventListener('gesturechange', prevent, { passive: false });
  return () => {
    host.removeEventListener('wheel', wheel, true);
    host.removeEventListener('touchmove', touch);
    host.removeEventListener('gesturestart', prevent);
    host.removeEventListener('gesturechange', prevent);
  };
}
