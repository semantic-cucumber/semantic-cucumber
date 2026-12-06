export type { PageCapture } from '../captures';

/**
 * What the screens of a front ask of the page around them: the scenario it shows with its Box, the replay a capture
 * leads to.
 */
export interface FrontPageLinks {
  readonly showScenarioIn?: (container: Element, key: string) => void;
  readonly openCaptureReplay?: (scenario: string, frame: number) => void;
}
