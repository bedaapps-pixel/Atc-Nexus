/** Speaking to the assistant, and hearing it. */
export const VOICE = {
  speak: "Speak",
  listening: "Listening",
  begin: "Say your question.",
  finish: "Finish",
  away: "Throw it away",
  check: "Read it, put it right if needed, then send.",
  language: "The language you speak",
  read: "Read it aloud",
  quiet: "Stop reading",
};
/** Why nothing was heard. */
export const NOT_HEARD = {
  allowed: "The browser does not let Nexus use the microphone. Allow it beside the address of the page, open the page again, and press the microphone.",
  nothing: "Nothing was heard. Press the microphone and say it again.",
  microphone: "No microphone was found. Connect one, or write your question.",
  away: "The browser could not reach the service that turns speech into words. Try again, or write your question.",
  other: "The browser stopped listening. Try again, or write your question.",
};
export const VOICE_SETTINGS = {
  title: "Speaking",
  on: "Questions can be spoken",
  where: "The browser turns speech into words: Chrome at Google, Safari at Apple. The sound goes there with every name in it, and Nexus cannot hide those as it does in writing. Other browsers have no microphone here. An answer is read aloud by the device itself.",
  opened: "Questions can be spoken now. Whoever has a page open sees the microphone after opening it again.",
  closed: "Questions can only be written now.",
};
