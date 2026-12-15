import { InfoTip } from "./ui/InfoTip.jsx";

// Keep the existing accessible name for the field help trigger.
export function InfoButton({ label, text }) {
  return <InfoTip label={label} ariaLabel={"คำอธิบาย " + label} lines={[text]} />;
}
