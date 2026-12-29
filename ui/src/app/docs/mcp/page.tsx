/** /docs/mcp: the coding agents part of the docs as its own page. */
import { TopicPage, topicMetadata } from '../_docs/topic-page';
import { CodingAgentsDocs } from '../_sections/coding-agents';

/** Its own title, description and canonical address. */
export const metadata = topicMetadata('mcp');

/** The coding agents docs page. */
export default function McpTopic() {
  return (
    <TopicPage slug="mcp">
      <CodingAgentsDocs />
    </TopicPage>
  );
}
