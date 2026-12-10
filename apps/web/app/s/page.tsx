import { AgentChatErrorBoundary } from "@/app/_components/agent-chat-error-boundary";
import { AgentChat } from "@/app/_components/agent-chat";

export default function NewSessionPage() {
  return (
    <AgentChatErrorBoundary>
      <AgentChat sessionless />
    </AgentChatErrorBoundary>
  );
}
