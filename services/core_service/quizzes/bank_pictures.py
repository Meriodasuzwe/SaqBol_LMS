"""Resolve embedded OOXML pictures inside the already bounded upload only."""
import posixpath
from io import BytesIO

from defusedxml.ElementTree import fromstring
from PIL import Image

from .bank_workbook import SHEET, WorkbookError

REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
DRAW = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
WP = '{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
BLIP = DRAW + 'blip'


class Pictures:
    def __init__(self, archive, folder):
        self.archive = archive
        self.folder = folder
        self.media = {p for p in archive.namelist() if p.startswith(folder + '/media/') and not p.endswith('/')}
        self.used = set()
        self.rels = {}
        self.remaining = 24_000_000
        self.count = 0

    def xml(self, path):
        return fromstring(self.archive.read(path), forbid_dtd=True)

    def target(self, part, ident, kind):
        directory, name = posixpath.split(part)
        if part not in self.rels:
            self.rels[part] = list(self.xml(f'{directory}/_rels/{name}.rels'))
        matches = [r for r in self.rels[part] if r.get('Id') == ident]
        if (not ident or len(matches) != 1 or matches[0].get('TargetMode', 'Internal') != 'Internal'
                or not matches[0].get('Type', '').endswith('/' + kind)):
            raise WorkbookError('Вставьте рисунок из файла без внешних ссылок.')
        path = posixpath.normpath(posixpath.join(directory, matches[0].get('Target', ''))).lstrip('/')
        if not path.startswith(self.folder + '/'):
            raise WorkbookError('Недопустимый путь внутри документа.')
        return path

    def picture(self, part, node):
        refs = list(node.iter(BLIP))
        if len(refs) != 1 or refs[0].get(REL + 'link') or node.find('.//{*}pic') is None:
            raise WorkbookError('Нужен один встроенный рисунок PNG или JPEG.')
        if any(v != '0' for rect in node.iter(DRAW + 'srcRect') for v in rect.attrib.values()):
            raise WorkbookError('Обрежьте файл до вставки. Office сохраняет скрытые части рисунка.')
        path = self.target(part, refs[0].get(REL + 'embed'), 'image')
        self.count += 1
        if self.count > 25 or path not in self.media or self.archive.getinfo(path).file_size > 525000:
            raise WorkbookError('До 25 встроенных иллюстраций, каждая до 525 000 байт.')
        self.used.add(path)
        raw = self.archive.read(path)
        try:
            with Image.open(BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as image:
                self.remaining -= image.width * image.height
        except (Image.DecompressionBombError, OSError, SyntaxError, ValueError) as exc:
            raise WorkbookError('Проверьте формат иллюстрации.') from exc
        if self.remaining < 0:
            raise WorkbookError('Слишком много пикселей. Разделите файл на части.')
        return raw

    def check(self):
        if self.used != self.media:
            raise WorkbookError('В документе есть рисунки без однозначной привязки к вопросам.')


def word_pictures(archive, part, doc):
    pictures = Pictures(archive, 'word')
    result = {}
    for drawing in doc.findall('.//{*}drawing'):
        if len(drawing) != 1 or drawing[0].tag != WP + 'inline':
            raise WorkbookError('Рисунок Word должен быть «В тексте» на отдельной строке.')
        result[drawing] = pictures.picture(part, drawing)
    pictures.check()
    return result


def excel_pictures(archive):
    pictures = Pictures(archive, 'xl')
    if not pictures.media and not any(p.startswith('xl/drawings/') for p in archive.namelist()):
        return {}
    book = 'xl/workbook.xml'
    tab = pictures.xml(book).find(f".//{{*}}sheet[@name='{SHEET}']")
    if tab is None:
        raise WorkbookError('Нет листа «Вопросы».')
    sheet = pictures.target(book, tab.get(REL + 'id'), 'worksheet')
    result = {}
    drawings = pictures.xml(sheet).findall('{*}drawing')
    if len(drawings) != 1:
        raise WorkbookError('Вставляйте рисунки только поверх ячеек листа «Вопросы».')
    part = pictures.target(sheet, drawings[0].get(REL + 'id'), 'drawing')
    for anchor in pictures.xml(part):
        start = anchor.find('{*}from')
        if (anchor.tag.split('}')[-1] not in ('oneCellAnchor', 'twoCellAnchor')
                or start is None or start.findtext('{*}col') != '16' or anchor.find('{*}pic') is None):
            raise WorkbookError('Расположите верхний левый угол рисунка в колонке Q напротив вопроса.')
        row = int(start.findtext('{*}row')) + 1
        if row in result:
            raise WorkbookError(f'Строка {row}: допустим один рисунок.')
        result[row] = pictures.picture(part, anchor)
    pictures.check()
    return result
