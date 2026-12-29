// What is typed is checked by the server, either as it is typed or once it is submitted.
export class TextCheck {
  private isAccepted = false;
  private answering: (() => void) | undefined;
  // Checks answer in the order they are asked: only the last submission's says whether to answer.
  private awaited = 0;

  get accepted(): boolean {
    return this.isAccepted;
  }

  recordOutcome(accepted: boolean): void {
    this.isAccepted = accepted;
  }

  restart(): void {
    this.isAccepted = false;
    this.answering = undefined;
    this.awaited = 0;
  }

  submit(answering: () => void): void {
    this.answering = answering;
    this.awaited += 1;
  }

  forgetSubmission(): void {
    this.answering = undefined;
  }

  submissionChecked(): (() => void) | undefined {
    this.awaited = Math.max(0, this.awaited - 1);
    if (this.awaited > 0) return undefined;
    const answering = this.answering;
    this.answering = undefined;
    return answering;
  }
}
