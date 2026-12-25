import { Button, Dialog, Field, Segmented } from "hadi-ui";
import { USUAL, type Size } from "./own";
import { ROOMS, SIZE, TEXTS } from "./words/size";

/** Each press counts at once, so there is nothing to save. */
export function SizeDialog({ size, onSize, onClose }: { size: Size; onSize: (next: Size) => void; onClose: () => void }) {
  const usual = size.text === USUAL.text && size.room === USUAL.room;
  return (
    <Dialog
      open
      onClose={onClose}
      title={SIZE.title}
      actions={
        <>
          <Button disabled={usual} onClick={() => onSize(USUAL)}>{SIZE.usual}</Button>
          <Button variant="main" onClick={onClose}>{SIZE.done}</Button>
        </>
      }
    >
      <div className="nx-gap nx-size">
        <Field label={SIZE.text}><Segmented label={SIZE.text} value={size.text} onChange={(text) => onSize({ ...size, text: text as Size["text"] })} options={TEXTS} /></Field>
        <Field label={SIZE.room}><Segmented label={SIZE.room} value={size.room} onChange={(room) => onSize({ ...size, room: room as Size["room"] })} options={ROOMS} /></Field>
        <p className="hd-note">{SIZE.means}</p>
      </div>
    </Dialog>
  );
}
