/** A calm, actionable account limit message within the conversation. */
import type { PlanNotice } from '../model/plan-notice.ts';
import { Button, Icon } from '../../../ui/index.ts';
import './plan-notice.css';
/** Presentation and the browser-owned destination, with no arbitrary links. */
interface Props {
  /** Validated billing state. */
  notice: PlanNotice;
  /** Opens the connected workspace's billing page. */
  open: () => void;
  /** Opens the model card, for a notice a person's own key lifts. */
  addKey?: () => void;
}
/** Plan limits preserve the task context and provide one clear next action. */
export function PlanNoticeCard({ notice, open, addKey }: Props) {
  return (
    <section className="plan-notice" role="status" aria-label={notice.title}>
      <div className="plan-notice-top">
        <span className="plan-notice-mark" aria-hidden="true">
          <Icon name="spark" />
        </span>
        <span>{notice.label}</span>
      </div>
      <h2>{notice.title}</h2>
      {notice.usage && <p className="plan-notice-usage">{notice.usage}</p>}
      <p>{notice.body}</p>
      {notice.keyAction && addKey && (
        <Button type="button" variant="primary" compact block className="plan-notice-key" onClick={addKey}>
          {notice.keyAction}
        </Button>
      )}
      <Button type="button" variant="secondary" compact block className="plan-notice-action" onClick={open}>
        {notice.action}
        <span aria-hidden="true">↗</span>
      </Button>
      <p className="plan-notice-footnote">
        Already upgraded? Check that this browser and your subscription use the same Oya account.
      </p>
    </section>
  );
}
