/** Published rc.8 declaration deltas: SubagentCapabilities, SubagentProvider,
 * ToolDefinition, and WorkflowStartRequest. */
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { WorkflowAgentInfo } from '@deepseek-ai/dsh-workflow'

declare module '@deepseek-ai/dsh-subagent' {
  interface SubagentCapabilities {
    readonly toolPresentation: boolean
    readonly toolAccess: boolean
  }

  interface SubagentProvider {
    readonly sessionBacked: boolean
  }
}

declare module '@deepseek-ai/dsh-tools' {
  interface ToolDefinition {
    readonly workspaceAccess?: 'read' | 'write'
  }
}

declare module '@deepseek-ai/dsh-workflow' {
  interface WorkflowStartRequest {
    validateChildResult?: (
      agent: WorkflowAgentInfo & {
        readonly localAgent: Agent | undefined
        readonly sessionStartSeq: number | undefined
      },
      result: unknown,
    ) => void
  }
}
