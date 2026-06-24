import mobase

from .plugin import BulkArchiveInstaller


def createPlugin() -> mobase.IPlugin:
    return BulkArchiveInstaller()
