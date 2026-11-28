import { useLayoutEffect, useRef, useState } from 'react';

// Watch content height as well as text: wrapping and resizing can move the end.
export function useLogFollow(identity, revision, { followOnScroll = false, threshold = 80 } = {}) {
  const viewport = useRef(null), content = useRef(null), pinned = useRef(true);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => { pinned.current = true; setFollowing(true); }, [identity]);
  useLayoutEffect(() => { pinned.current = following; }, [following]);
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!followOnScroll || !node) return;
    const onScroll = () => {
      // Decide from the user's scroll position, before new text increases height.
      const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight <= threshold;
      pinned.current = nearBottom;
      setFollowing(nearBottom);
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => node.removeEventListener('scroll', onScroll);
  }, [identity, followOnScroll, threshold]);
  useLayoutEffect(() => {
    const scroll = () => {
      if (pinned.current && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
    };
    scroll();
    const observer = new ResizeObserver(scroll);
    if (viewport.current) observer.observe(viewport.current);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, [identity, revision, following]);
  return { viewport, content, following, setFollowing };
}
