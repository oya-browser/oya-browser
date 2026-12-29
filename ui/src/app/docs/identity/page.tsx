/** /docs/identity: the profiles and logins part of the docs as its own page. */
import { TopicPage, topicMetadata } from '../_docs/topic-page';
import { ProfilesDocs } from '../_sections/profiles';

/** Its own title, description and canonical address. */
export const metadata = topicMetadata('identity');

/** The profiles and logins docs page. */
export default function IdentityTopic() {
  return (
    <TopicPage slug="identity">
      <ProfilesDocs />
    </TopicPage>
  );
}
