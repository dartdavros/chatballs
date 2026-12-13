"""Channels uses persistent Redis TCP connections for realtime subscriptions."""
import socket


def channel_layers(address, *, cloud, testing):
    if testing:
        return {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}

    host = {"address": address}
    if cloud and address.startswith(("redis://", "rediss://")):
        # Both cloud zones lost idle connections after ten minutes. Keep TCP
        # active without scheduling Redis writes or extending group membership.
        host["socket_keepalive"] = True
        if all(hasattr(socket, name) for name in ("TCP_KEEPIDLE", "TCP_KEEPINTVL", "TCP_KEEPCNT")):
            host["socket_keepalive_options"] = {
                socket.TCP_KEEPIDLE: 50,
                socket.TCP_KEEPINTVL: 15,
                socket.TCP_KEEPCNT: 3,
            }
    return {"default": {
        "BACKEND": "chatballs.realtime_channels.RealtimeChannelLayer",
        "CONFIG": {"hosts": [host]},
    }}
