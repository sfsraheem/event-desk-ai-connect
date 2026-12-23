import type { ToolCallOptions, ToolListOptions, ToolSource } from '@tensorpass/aiconnect';

/** Passes every call through, and says when one has finished, so the page can refresh. */
export class NotifyingToolSource implements ToolSource {
  constructor(
    private readonly source: ToolSource,
    private readonly onFinished: (toolName: string) => void,
  ) {}

  listTools(options?: ToolListOptions) {
    return this.source.listTools(options);
  }

  async callTool(name: string, args: Record<string, unknown>, options?: ToolCallOptions) {
    try {
      return await this.source.callTool(name, args, options);
    } finally {
      // Also after a failure: the server may have acted before the reply was lost.
      this.onFinished(name);
    }
  }
}
