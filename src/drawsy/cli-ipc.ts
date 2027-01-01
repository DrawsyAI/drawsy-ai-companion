type ReadinessChannel = Pick<NodeJS.Process, "connected" | "send" | "disconnect">;

const parentDisconnected = (error: unknown) => {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === "EPIPE" || code === "ERR_IPC_CHANNEL_CLOSED";
};

export const notifyCliReady = async (channel: ReadinessChannel = process): Promise<void> => {
  if (!channel.connected || !channel.send) return;
  await new Promise<void>((resolve, reject) => {
    const finish = (error: Error | null) => {
      if (error && !parentDisconnected(error)) { reject(error); return; }
      try {
        if (channel.connected) channel.disconnect();
        resolve();
      } catch (disconnectError) {
        if (parentDisconnected(disconnectError) || (disconnectError as NodeJS.ErrnoException).code === "ERR_IPC_DISCONNECTED") resolve();
        else reject(disconnectError);
      }
    };
    try { channel.send!({ ready: true }, finish); }
    catch (error) { finish(error as Error); }
  });
};
