import { useCallback, useState } from 'react';

export const VALIDATION_FEEDBACK_TITLE = 'Please check your entries';
export const REQUEST_FEEDBACK_TITLE = 'Unable to complete request';

export function useFeedbackModal() {
  const [feedback, setFeedback] = useState(null);

  const showFeedback = useCallback((message, title = REQUEST_FEEDBACK_TITLE, variant = 'error') => {
    if (!message) return;
    setFeedback({ message, title, variant });
  }, []);

  const clearFeedback = useCallback(() => setFeedback(null), []);

  return { feedback, showFeedback, clearFeedback };
}
