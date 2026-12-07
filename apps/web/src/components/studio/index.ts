/** Contract C: presentational studio components. No network, wallet or storage here. */
export { StudioNav, type StudioSection } from "./studio-nav";
export { Stepper, type StepperStep, type StepStatus } from "./stepper";
export { WorkCard, type WorkCardProps } from "./work-card";
export { MilestoneList, type MilestoneListItem, type MilestoneItemStatus } from "./milestone-list";
export { ChallengeCard, type ChallengeCardProps } from "./challenge-card";
export { CanvasStamp, renderStampPng } from "./canvas-stamp";
export { Dropzone, DROPZONE_DEFAULTS, type DropzoneProps, type DropzoneKind, type HashedFile } from "./dropzone";
export {
  MarkerEditor,
  formatMarkerTime,
  parseMarkerTime,
  type MarkerTarget,
  type TimelapseMarker,
} from "./marker-editor";
export { LocalTime } from "./local-time";
