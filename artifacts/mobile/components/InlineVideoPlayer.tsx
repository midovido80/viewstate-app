import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
/** Mounted only after a tap and a capability check; hook releases the player on close. */
export default function InlineVideoPlayer({
  uri,
  onError,
}: {
  uri: string;
  onError: () => void;
}) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.play();
  });
  useEffect(() => {
    const listener = player.addListener("statusChange", (event) => {
      if (event.status === "error") onError();
    });
    if (player.status === "error") onError();
    return () => listener.remove();
  }, [player, onError]);
  return (
    <VideoView
      player={player}
      nativeControls
      allowsPictureInPicture={false}
      contentFit="contain"
      style={StyleSheet.absoluteFill}
    />
  );
}
