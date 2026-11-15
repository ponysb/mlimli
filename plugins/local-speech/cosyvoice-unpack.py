import pathlib
import stat
import sys
import zipfile

archive, destination = sys.argv[1:]
root = pathlib.Path(destination).resolve()
with zipfile.ZipFile(archive) as source:
    for info in source.infolist():
        parts = pathlib.PurePosixPath(info.filename).parts[1:]
        if not parts:
            continue
        if stat.S_ISLNK(info.external_attr >> 16):
            continue  # training recipe links are not required for inference
        if info.file_size > 100 * 1024 * 1024:
            raise ValueError('Unsafe source archive')
        target = root.joinpath(*parts).resolve()
        if not target.is_relative_to(root):
            raise ValueError('Source archive escapes destination')
        if info.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(source.read(info))
