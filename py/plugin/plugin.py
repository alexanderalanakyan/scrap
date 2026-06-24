from PyQt6.QtGui import QIcon
from __future__ import annotations

from pathlib import Path
import re
from typing import List

import mobase

from PyQt6.QtWidgets import (
    QApplication,
    QFileDialog,
    QMessageBox,
    QProgressDialog,
)



def display(self) -> None:
    parent = self._parentWidget()

    folder = QFileDialog.getExistingDirectory(
        parent,
        self.__tr("Select Folder"),
    )

    if not folder:
        return

    archive = next(Path(folder).glob("*.7z"), None)

    if archive is None:
        QMessageBox.information(parent, "Test", "No archive found.")
        return

    QMessageBox.information(parent, "Test", f"Installing\n{archive}")

    mod = self._organizer.installMod(str(archive))

    QMessageBox.information(
        parent,
        "Result",
        f"Returned: {mod!r}",
    )