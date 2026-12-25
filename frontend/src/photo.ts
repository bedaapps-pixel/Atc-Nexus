/** A photo, made ready before it is sent: the server takes one size, and nothing but the picture (backend/team/pictures.py). */

/** `SIDE` there. */
const SIDE = 256;

/** The middle of a picture as a square of that size. Drawn anew, so that where and with what it was taken stays here. Null: the browser cannot read it. */
export async function square(file: Blob): Promise<Blob | null> {
  const image = await createImageBitmap(file).catch(() => null);
  const paper = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
  const pen = paper.getContext("2d");
  if (!image || !pen) return null;
  const side = Math.min(image.width, image.height);
  pen.fillStyle = "white"; // behind what can be seen through: a JPEG would have it black
  pen.fillRect(0, 0, SIDE, SIDE);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  image.close();
  return new Promise((done) => paper.toBlob(done, "image/jpeg", 0.85));
}
