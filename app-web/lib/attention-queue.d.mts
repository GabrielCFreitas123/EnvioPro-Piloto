type Attention = 'atrasado' | 'hoje' | 'sem_retorno' | 'futuro';
export function attentionQueue<T extends { id: string; stage: string; nextFollowUp: string | null }>(
  contacts: T[],
  today: string,
): { queue: (T & { attention: Attention })[]; invalidDates: string[] };
