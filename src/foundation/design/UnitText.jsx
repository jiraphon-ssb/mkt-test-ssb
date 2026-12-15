import { unitParts } from "./compact.js";

export function UnitText({ children }) {
  if (typeof children !== "string") return children;
  return unitParts(children).map((piece, index) =>
    index % 2 ? <span className="ui-unit" key={index}>{piece}</span> : piece
  );
}
