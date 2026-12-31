"""Version 1 Excel template and bounded, read-only extraction of its data sheet."""
from io import BytesIO
from zipfile import ZipFile

from .common_subjects import RULES
from .exam_blueprint import TOPIC_RULES

TGO = {code: RULES[code] for code in ('TGO-01', 'TGO-02', 'TGO-03', 'TGO-04')}

SHEET = 'Вопросы'
REFERENCE = 'Справочник'
LETTERS = 'ABCDEFGH'
HEADERS = ('Предмет', 'Код темы', 'Уровень', 'Язык', 'Назначение', 'Вопрос',
           *LETTERS, 'Ответы', 'Объяснение')
SUBJECTS = {'АиСД': 'first_subject', 'Базы данных': 'second_subject', 'ТГО': 'readiness'}
USAGES = {'Пробник': 'exam', 'Тренировка': 'training', 'Оба': 'both'}
MAX_ROWS = 500
# Leave headroom for multipart headers and the confirmation token at the gateway.
MAX_BYTES = 900 * 1024
MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'


class WorkbookError(ValueError):
    pass


def template():
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.workbook.defined_name import DefinedName
    from openpyxl.worksheet.datavalidation import DataValidation

    book = Workbook()
    sheet = book.active
    sheet.title = SHEET
    sheet.append(HEADERS)
    sheet.freeze_panes = 'C2'
    sheet.sheet_format.defaultRowHeight = 36
    ref = book.create_sheet(REFERENCE)
    ref.append(['Код темы', 'Предмет', 'Тема', 'Уровни'])
    for rule in (*TOPIC_RULES, *TGO.values()):
        subject = next(label for label, key in SUBJECTS.items() if key == rule['subject'])
        ref.append([rule['code'], subject, rule['title'], ', '.join(rule['quotas'])])
        ref.row_dimensions[ref.max_row].height = 45
        ref.cell(ref.max_row, 3).alignment = Alignment(wrap_text=True, vertical='center')
    ref.freeze_panes = 'A2'
    book.defined_names.add(DefinedName('TopicCodes', attr_text=f"'{REFERENCE}'!$A$2:$A${ref.max_row}"))
    for column, formula in {
        'A': '"' + ','.join(SUBJECTS) + '"', 'B': 'TopicCodes', 'C': '"A,B,C"',
        'D': '"kk,ru"', 'E': '"' + ','.join(USAGES) + '"',
    }.items():
        validation = DataValidation(type='list', formula1=formula, showErrorMessage=True)
        validation.error = 'Выберите значение из списка.'
        sheet.add_data_validation(validation)
        validation.add(f'{column}2:{column}{MAX_ROWS+1}')

    for tab, widths in [(sheet, [19, 16, 14, 12, 20, 52, *([24]*8), 18, 52]),
                        (ref, [16, 20, 85, 18])]:
        tab.sheet_view.showGridLines = True
        tab.row_dimensions[1].height = 28
        for cell, width in zip(tab[1], widths):
            tab.column_dimensions[cell.column_letter].width = width
            cell.font = Font(name='Calibri', bold=True, color='FFFFFF', size=12)
            cell.fill = PatternFill('solid', fgColor='1458D6')
            cell.alignment = Alignment(vertical='center', indent=1)
    for col in 'ABCDEFGHIJKLMNOP':
        sheet.column_dimensions[col].number_format = '@'
        sheet.column_dimensions[col].alignment = Alignment(wrap_text=True, vertical='top')
    ref.column_dimensions['F'].width = 56
    for i, line in enumerate((
        'SAQBol  /  Как заполнить шаблон',
        f'До {MAX_ROWS} строк и {MAX_BYTES // 1024} КБ. Заполните лист «Вопросы». Сохраните заголовки.',
        'Выберите предмет и код темы. Допустимые уровни указаны слева.',
        'Язык: kk — казахский, ru — русский. «Оба» означает пробник и тренировку.',
        'Заполняйте варианты с A подряд. Укажите от 2 до 8 вариантов.',
        'Ответы запишите латинскими буквами через запятую. Например, A,C.',
        'АиСД — один верный ответ. Базы данных — от одного до трёх.',
        'ТГО — только «Пробник», 4–5 вариантов, один ответ. Разделы TGO-01–04.',
        'Пробник: вставьте рисунок поверх ячеек. Левый верхний угол в Q строки вопроса.',
        'Для переноса строки нажмите Alt+Enter. Вставляйте только текст, без формул.',
        'Объяснение можно оставить пустым. После импорта вопросы станут черновиками.',
    ), 1):
        cell = ref.cell(i, 6, line)
        cell.alignment = Alignment(wrap_text=True, vertical='center')
        cell.font = Font(bold=i == 1, color='1458D6' if i == 1 else '162B45')
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def _read(raw):
    from openpyxl import load_workbook
    from openpyxl.xml import DEFUSEDXML
    if not DEFUSEDXML:
        raise WorkbookError('Защищённый разбор Excel недоступен.')
    with ZipFile(BytesIO(raw)) as archive:
        entries = archive.infolist()
        if len(entries) > 100 or sum(e.file_size for e in entries) > 10 * 1024 * 1024:
            raise WorkbookError('Слишком большой объём данных внутри Excel.')
        if len({e.filename for e in entries}) != len(entries) or any(
            e.flag_bits & 1 or e.filename.lower().endswith('.bin')
            or e.filename.lower().startswith(('xl/externallinks/', 'xl/embeddings/'))
            for e in entries
        ):
            raise WorkbookError('Нужна книга без шифрования, макросов и внешних данных.')
        from .bank_pictures import excel_pictures
        pictures = excel_pictures(archive)
    book = load_workbook(BytesIO(raw), read_only=True, data_only=False, keep_links=False)
    try:
        if SHEET not in book or set(book.sheetnames) - {SHEET, REFERENCE}:
            raise WorkbookError('Используйте лист «Вопросы» из шаблона без дополнительных листов.')
        sheet = book[SHEET]
        sheet.reset_dimensions()  # Do not trust cached dimensions from the uploaded workbook.
        rows = []
        size = 0
        for number, cells in enumerate(sheet.iter_rows(), 1):
            if number > MAX_ROWS + 1:
                raise WorkbookError(f'В шаблоне разрешены строки 2–{MAX_ROWS+1}.')
            if len(cells) > len(HEADERS) and any(c.value is not None for c in cells[len(HEADERS):]):
                raise WorkbookError(f'Строка {number}: лишние данные после столбца «Объяснение».')
            values = []
            for field, cell in zip(HEADERS, cells):
                if cell.data_type in ('f', 'e') or (cell.value is not None and type(cell.value) is not str):
                    raise WorkbookError(f'Строка {number}, {field}: нужен текст без формул. Выберите текстовый формат.')
                value = cell.value or ''
                size += len(value)
                if size > 2_000_000:
                    raise WorkbookError('Слишком много текста. Разделите файл на части.')
                values.append(value)
            if number == 1:
                if tuple(values) != HEADERS:
                    raise WorkbookError('Строка 1: восстановите названия и порядок столбцов из шаблона.')
            elif any(values):
                row = values + [''] * (len(HEADERS) - len(values))
                if number in pictures:
                    row.append(pictures.pop(number))
                rows.append((number, row))
        if pictures:
            raise WorkbookError(f'Строка {min(pictures)}: нет вопроса для рисунка.')
        if not rows:
            raise WorkbookError('Заполните хотя бы одну строку на листе «Вопросы».')
        return rows
    finally:
        book.close()


def read_rows(raw):
    try:
        return _read(raw)
    except WorkbookError:
        raise
    except Exception as exc:
        # ZIP, XML and Excel parser errors must not expose internals or file data.
        raise WorkbookError('Не удалось прочитать книгу. Сохраните шаблон в формате .xlsx.') from exc
