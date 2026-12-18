export class MikiriWorkerController {
  constructor(post: (message: unknown) => void);
  handle(message: unknown): Promise<void>;
}
