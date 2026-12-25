/** The whole screen, out of a press alone: a browser gives it for nothing else. One that refuses shows the page in its window. */
export const fillScreen = () => void document.documentElement.requestFullscreen?.().catch(() => undefined);
