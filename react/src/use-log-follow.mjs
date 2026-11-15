import { useLayoutEffect, useRef, useState } from 'react';

// Watch content height as well as text: wrapping and resizing can move the end.
export function useLogFollow(identity, revision) {
  const viewport = useRef(null), content = useRef(null);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => { setFollowing(true); }, [identity]);
  useLayoutEffect(() => {
    if (!following) return;
    const scroll = () => {
      if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
    };
    scroll();
    const observer = new ResizeObserver(scroll);
    if (viewport.current) observer.observe(viewport.current);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, [identity, revision, following]);
  return { viewport, content, following, setFollowing };
}
