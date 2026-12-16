// A grey block that stands in for text while data loads. It holds a non-breaking space, so it takes the
// height of a real line of text in its place, and its width is set to look like the real value.
export const Sk = ({ w }: { w: number | string }) => (
  <span className="sk" style={{ width: w }} aria-hidden="true">{"\u00a0"}</span>
);
