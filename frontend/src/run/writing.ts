/** Something is written there and not saved: no step may take the page away from under it. */
export const writing = () => !!document.querySelector(".hd-dialog") || onPage();
/** The same on the page itself, whatever window is over it. */
export const onPage = () => !!document.querySelector(`#hd-main :is(aside, tbody) input[type=checkbox]:checked, #hd-main .hd-bulk`) || [...document.querySelectorAll<HTMLInputElement>(`#hd-main :is(textarea, form input:not([type=checkbox], [type=radio]))`)].some((e) => e.value.trim() !== "");
