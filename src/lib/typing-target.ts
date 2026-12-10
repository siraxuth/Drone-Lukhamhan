/** True when a key event belongs to a text field, so global shortcuts must leave it alone.
 * Monaco takes input through an EditContext div, which is none of input/textarea/contenteditable. */
export function isTypingTarget(target: EventTarget | null, extra = ''): boolean {
  return target instanceof HTMLElement
    && !!target.closest(`input,textarea,select,[contenteditable="true"],[role="textbox"],.monaco-editor${extra ? `,${extra}` : ''}`);
}
