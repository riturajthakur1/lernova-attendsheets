"""Keep existing Unicode log messages usable in Windows terminals and pipes."""
import sys


def configure_console_streams(streams=None, platform_name=None):
    if (platform_name or sys.platform) != "win32":
        return
    for stream in streams if streams is not None else (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            try:
                reconfigure(encoding="utf-8", errors="backslashreplace")
            except (OSError, ValueError):
                # Test capture and closed/nonstandard streams may not support this.
                pass
