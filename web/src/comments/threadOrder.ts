type ThreadedComment = {
  id: string;
  parent_comment_id: string | null;
};

export function orderCommentsByThreadDepth<Comment extends ThreadedComment>(
  comments: readonly Comment[],
  order: 'parents-first' | 'children-first',
): Comment[] {
  const selectedById = new Map(comments.map((comment) => [comment.id, comment]));
  const depth = (comment: Comment) => {
    let current = comment;
    let result = 0;
    const visited = new Set([comment.id]);
    while (current.parent_comment_id) {
      const parent = selectedById.get(current.parent_comment_id);
      if (!parent || visited.has(parent.id)) break;
      visited.add(parent.id);
      current = parent;
      result += 1;
    }
    return result;
  };
  return [...comments].sort((left, right) => (
    order === 'parents-first' ? depth(left) - depth(right) : depth(right) - depth(left)
  ));
}
