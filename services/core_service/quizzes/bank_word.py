"""Bounded, text-only DOCX import for the existing draft question bank."""
from io import BytesIO
import re
from xml.sax.saxutils import escape
from zipfile import BadZipFile, ZIP_STORED, ZIP_DEFLATED, ZipFile

from defusedxml import ElementTree as ET
from defusedxml.common import DefusedXmlException
from xml.etree.ElementTree import ParseError
from zlib import error as ZipError

from .bank_workbook import LETTERS, MAX_BYTES, MAX_ROWS, WorkbookError

FULL_MOCK = 'm094_full'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
CT = '{http://schemas.openxmlformats.org/package/2006/content-types}'
DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
DOCUMENT_TYPE = DOCX + '.main+xml'
DOCUMENT = 'word/document.xml'
MAX_PACKAGE = 8 * 1024 * 1024
MAX_XML = 3 * 1024 * 1024
QUESTION = re.compile(r'^\s*([0-9]{1,4})[.)]\s*(.*?)\s*$')
# A dot needs a boundary so SQL qualifiers like A.id stay in the text.
OPTION = re.compile(r'^\s*([A-Ha-hАаВвСсЕеНн])(?:\)|\.(?=\s|$))\s*(.*?)\s*$')
ANSWER = re.compile(r'^\s*(?:ответ(?:ы)?|жауап(?:тар)?|answer(?:s)?)\s*:\s*(.*?)\s*$', re.I)
KEY_TITLE = re.compile(r'^\s*(?:ключ(?: ответов)?|правильные ответы|ответы|жауаптар(?: кілті)?|answer key|answers)\s*:?\s*$', re.I)
EXPLANATION = re.compile(r'^\s*(?:объяснение|түсіндірме|explanation)\s*:\s*(.*?)\s*$', re.I)
KEYS = re.compile(r'^\s*([0-9]{1,4})\s*[.):\-–—]\s*(.*?)\s*$')
LETTERS_RU = str.maketrans('АВСЕН', 'ABCEH')
UNSUPPORTED = {'tbl', 'pict', 'object', 'altChunk', 'oMath', 'oMathPara',
               'ins', 'del', 'moveFrom', 'moveTo', 'footnoteReference', 'endnoteReference',
               'fldSimple', 'instrText', 'txbxContent'}


def _xml(archive, name, limit=MAX_XML):
    info = archive.getinfo(name)
    if info.file_size > limit:
        raise WorkbookError('Слишком много текста или служебных данных в Word.')
    with archive.open(info) as part:
        data = part.read(limit + 1)
    if len(data) > limit:
        raise WorkbookError('Слишком много текста или служебных данных в Word.')
    return ET.fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)


def _body(raw):
    if not raw or len(raw) > MAX_BYTES:
        raise WorkbookError('Нужен непустой файл .docx до 900 КБ.')
    with ZipFile(BytesIO(raw)) as archive:
        items = archive.infolist()
        names = {item.filename for item in items}
        if (len(items) > 100 or len(items) != len(names)
                or sum(item.file_size for item in items) > MAX_PACKAGE):
            raise WorkbookError('Слишком большой или некорректный архив Word.')
        if any(item.flag_bits & 1 or item.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
               or item.filename.casefold().endswith('.bin')
               or item.filename.casefold().startswith(('word/embeddings/', 'word/activex/'))
               for item in items):
            raise WorkbookError('Нужен обычный .docx без шифрования, макросов и вложений.')
        types = _xml(archive, '[Content_Types].xml', 256 * 1024)
        if not any(node.get('PartName') == '/' + DOCUMENT and node.get('ContentType') == DOCUMENT_TYPE
                   for node in types.findall(CT + 'Override')):
            raise WorkbookError('Нужен обычный файл Word в формате .docx.')
        from .bank_pictures import word_pictures
        doc = _xml(archive, DOCUMENT)
        pictures = word_pictures(archive, DOCUMENT, doc)
        styles = {}
        if 'word/styles.xml' in names:
            for node in _xml(archive, 'word/styles.xml').findall(W + 'style'):
                style = node.get(W + 'styleId')
                base = node.find(W + 'basedOn')
                styles[style] = (node.find(W + 'pPr/' + W + 'numPr') is not None,
                                 base.get(W + 'val') if base is not None else None)
    body = doc.find(W + 'body') if doc.tag == W + 'document' else None
    if body is None:
        raise WorkbookError('В Word не найден основной текст документа.')
    return body, styles, pictures


def _numbering(paragraph, styles):
    props = paragraph.find(W + 'pPr')
    if props is None:
        return False
    if props.find(W + 'numPr') is not None:
        return True
    marker = props.find(W + 'pStyle')
    name = marker.get(W + 'val') if marker is not None else None
    visited = set()
    while name and name not in visited:
        visited.add(name)
        numbered, name = styles.get(name, (False, None))
        if numbered:
            return True
    return False


def _lines(raw):
    body, styles, pictures = _body(raw)
    for node in body:
        if node.tag == W + 'sectPr':
            continue
        if node.tag != W + 'p' or any(n.tag.split('}', 1)[-1] in UNSUPPORTED for n in node.iter()):
            raise WorkbookError('Используйте текстовые абзацы без таблиц, формул и исправлений.')
        drawings = list(node.iter(W + 'drawing'))
        if drawings:
            if len(drawings) != 1 or any((t.text or '').strip() for t in node.iter(W + 't')):
                raise WorkbookError('Поместите рисунок в отдельный абзац перед вариантом A.')
            yield pictures.pop(drawings[0])
            continue
        content = []
        for part in node.iter():
            if part.tag == W + 't':
                content.append(part.text or '')
            elif part.tag == W + 'noBreakHyphen':
                content.append('\u2011')
            elif part.tag == W + 'softHyphen':
                content.append('\u00ad')
            elif part.tag == W + 'tab':
                content.append('\t')
            elif part.tag in (W + 'br', W + 'cr'):
                content.append('\n')
        lines = ''.join(content).split('\n')
        if _numbering(node, styles) and lines[0].strip() and not (QUESTION.match(lines[0]) or OPTION.match(lines[0])):
            raise WorkbookError('Нумерация Word: напечатайте номера и буквы вручную, например 1. Вопрос и A. Вариант.')
        yield from lines
    if pictures:
        raise WorkbookError('Проверьте расположение рисунков в вопросах.')


def _letters(text):
    normalized = re.sub(r'\s*[,;]\s*|\s+', ',', text.strip()).upper().translate(LETTERS_RU)
    # Compare keys independent of order, retaining duplicates for row validation.
    return ','.join(sorted(normalized.split(',')))


def _key(line):
    match = KEYS.fullmatch(line)
    if not match or not match[2]:
        raise WorkbookError('Ключ: укажите один номер и буквы ответа на каждой строке, например «1. A».')
    return int(match[1]), _letters(match[2])


def _read(raw, subject, language):
    questions, keys = {}, {}
    key_mode = False
    active = None
    field = None
    for line in _lines(raw):
        if isinstance(line, bytes):
            if key_mode or not active or field is not active['text'] or 'picture' in active:
                raise WorkbookError('Вставьте один рисунок после условия перед вариантом A.')
            active['picture'] = line
            continue
        if not line.strip():
            continue
        if KEY_TITLE.fullmatch(line):
            if not questions or key_mode:
                raise WorkbookError('Разместите один общий ключ после вопросов.')
            key_mode = True
            continue
        if key_mode:
            number, value = _key(line)
            if number not in questions or number in keys:
                raise WorkbookError(f'Ключ: неизвестный или повторный номер {number}.')
            keys[number] = value
            continue
        if m := QUESTION.fullmatch(line):
            number = int(m[1])
            if number <= 0 or number in questions:
                raise WorkbookError(f'Номер вопроса {number} недопустим или повторяется.')
            if len(questions) >= MAX_ROWS:
                raise WorkbookError(f'В одном файле разрешено до {MAX_ROWS} вопросов.')
            active = questions[number] = {'text':[m[2]], 'options':{}, 'answer': None, 'explanation': []}
            field = active['text']
            continue
        if active is None:
            # A standalone heading above the first numbered question is allowed.
            continue
        if m := OPTION.fullmatch(line):
            letter = m[1].upper().translate(LETTERS_RU)
            if letter != LETTERS[len(active['options']):len(active['options'])+1] or active['answer'] is not None or active['explanation']:
                raise WorkbookError(f'Вопрос {number}: разместите варианты A–H по порядку перед ответом.')
            field = active['options'][letter] = [m[2]]
        elif m := ANSWER.fullmatch(line):
            if active['answer'] is not None:
                raise WorkbookError(f'Вопрос {number}: строка ответа указана дважды.')
            active['answer'] = _letters(m[1])
            field = None
        elif m := EXPLANATION.fullmatch(line):
            if active['explanation']:
                raise WorkbookError(f'Вопрос {number}: объяснение указано дважды.')
            field = active['explanation']
            field.append(m[1])
        elif field is not None:
            field.append(line)
        else:
            raise WorkbookError(f'Вопрос {number}: непонятная строка после ответа. Для пояснения напишите «Объяснение:».')
    if not questions:
        raise WorkbookError('Не найдено вопросов. Начните каждый вопрос номером: 1. Вопрос.')
    if subject == FULL_MOCK and set(questions) != set(range(1, 51)):
        raise WorkbookError('Для полного М094 нужны вопросы 1–50: 1–30 АиСД, 31–50 базы данных.')
    rows = []
    for number, data in questions.items():
        row_subject = ('АиСД' if number <= 30 else 'Базы данных') if subject == FULL_MOCK else subject
        inline = data['answer']
        if inline is not None and number in keys and inline != keys[number]:
            raise WorkbookError(f'Вопрос {number}: ответы под вопросом и в ключе не совпадают.')
        answer = inline if inline is not None else keys.get(number, '')
        code = level = ''
        if row_subject == 'ТГО':
            prefix = re.match(r'^\[(TGO-\d\d) ([ABC])\]\s+', data['text'][0])
            if not prefix:
                raise WorkbookError(f'Вопрос {number}: укажите тему и уровень, например [TGO-02 B] перед условием.')
            code, level = prefix.groups()
            data['text'][0] = data['text'][0][prefix.end():]
        rows.append((number, [row_subject, code, level, language, 'Пробник',
                              '\n'.join(data['text']).strip(),
                              *('\n'.join(data['options'].get(letter, [])).strip() for letter in LETTERS),
                              answer, '\n'.join(data['explanation']).strip()]))
        if 'picture' in data:
            rows[-1][1].append(data['picture'])
    return rows


def read_word_rows(raw, subject, language):
    try:
        return _read(raw, subject, language)
    except (BadZipFile, ZipError, KeyError, OSError, RuntimeError, NotImplementedError, ParseError,
            DefusedXmlException, ValueError) as exc:
        if isinstance(exc, WorkbookError):
            raise
        raise WorkbookError('Не удалось прочитать документ. Сохраните его как обычный .docx.') from exc

def template():
    """Create a minimal edit-ready Word package without automatic numbering."""
    sentences = (
        'Пример / Үлгі / Example',
        '1. Как работает стек?',
        'A. Последним вошёл, первым вышел (LIFO)',
        'B. Первым вошёл, первым вышел (FIFO)',
        'Ответ: A',
        'Объяснение: Из стека первым извлекается последний добавленный элемент.',
    )
    paragraphs = ''.join('<w:p><w:r><w:t>' + escape(line) + '</w:t></w:r></w:p>' for line in sentences)
    stream = BytesIO()
    with ZipFile(stream, 'w', ZIP_DEFLATED) as archive:
        archive.writestr('[Content_Types].xml',
                         '<Types xmlns="' + CT[1:-1] + '">'
                         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                         '<Override PartName="/' + DOCUMENT + '" ContentType="' + DOCUMENT_TYPE + '"/></Types>')
        archive.writestr('_rels/.rels',
                         '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                         '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"'
                         ' Target="' + DOCUMENT + '"/></Relationships>')
        archive.writestr(DOCUMENT, '<w:document xmlns:w="' + W[1:-1] + '"><w:body>'
                         + paragraphs + '<w:sectPr/></w:body></w:document>')
    return stream.getvalue()
