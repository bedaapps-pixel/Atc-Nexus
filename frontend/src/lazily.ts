/** What is worked out for a question only when somebody asks it, and then once. */
export function lazily<Q, A>(work: (question: Q) => A): (question: Q) => A {
  const said = new Map<Q, { is: A }>();
  return (question) => {
    let it = said.get(question);
    if (!it) said.set(question, (it = { is: work(question) }));
    return it.is;
  };
}
