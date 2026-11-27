# Задание 1, вариант 7: SOAP-сервис управления контактами

Краткая теория и порядок демонстрации: [минимум для защиты](theory/readme.md).

Источник: `../Task1.docx`, раздел «Задания», седьмой пункт списка вариантов:

> Создать SOAP-сервис для системы управления контактами. Напишите DELETE-запрос, для удаления данных.

Общие требования: метод принимает входной параметр и возвращает сущность в XML; сущность содержит минимум пять полей; операция изменения данных соответствует варианту. База данных необязательна.

Реализованы сервер `server.js`, примеры XML в `requests`, Postman-коллекция и интеграционные тесты через настоящий curl с проверкой ответов по XSD. Исходный пример `../practice1` сохранён; контракт `service.wsdl` не изменён.

## Запуск

Нужен Node.js 20 или новее. Из корня репозитория:

```sh
cd lesson1/variant7
npm ci
npm start
```

Сервис: `http://localhost:8000/soap`. WSDL: `http://localhost:8000/soap?wsdl`. Дополнительных путей нет. Для другого порта: `PORT=8001 npm start` (адрес в исходном WSDL остаётся 8000).

Сервер использует стандартный модуль Node.js `http` и XML-парсер `saxes` с поддержкой пространств имён. Входная структура проверяется по подготовленному контракту; ответы сериализуются с XML-экранированием. Генерация конвертов и Fault находится в `server.js`, бизнес-операции — в объекте `operations`.

## Контракт

`service.wsdl`: SOAP 1.1, document/literal, namespace `urn:contact-service`, адрес `http://localhost:8000/soap`. SOAP-вызовы — HTTP POST с `Content-Type: text/xml; charset=utf-8`.

| Операция | SOAPAction | Вход | Выход |
| --- | --- | --- | --- |
| GetContact | `urn:contact-service#GetContact` | contactId: xsd:positiveInteger | contact: tns:Contact |
| DeleteContact | `urn:contact-service#DeleteContact` | contactId: xsd:positiveInteger | contactId: xsd:positiveInteger, deleted: xsd:boolean |

Контакт содержит шесть обязательных полей в порядке XSD:

| Поле | Тип | Содержание |
| --- | --- | --- |
| id | xsd:positiveInteger | Идентификатор |
| firstName | xsd:string | Имя |
| lastName | xsd:string | Фамилия |
| email | xsd:string | Электронная почта |
| phone | xsd:string | Телефон; строка сохраняет плюс и начальные нули |
| company | xsd:string | Организация |

`elementFormDefault="qualified"`: все элементы запросов, ответов и их дочерние поля относятся к `urn:contact-service`. Префикс может отличаться, URI должен совпадать. Envelope, Body и стандартный Fault относятся к `http://schemas.xmlsoap.org/soap/envelope/`.

Хранение — Map в памяти с начальными контактами 1 (Иван Иванов) и 2 (Анна Петрова); 999 отсутствует. Удаление меняет коллекцию; перезапуск восстанавливает начальные данные.

## Требование DELETE

`important.md` ограничивает SOAP вызовами POST, а вариант явно требует DELETE. Стандартная HTTP-привязка [SOAP 1.1, раздел 6](https://www.w3.org/TR/2000/NOTE-SOAP-20000508/#_Toc478383524) определяет POST. Проектное решение:

- SOAP DeleteContact вызывается POST `/soap` и описан в WSDL.
- Дополнительный HTTP DELETE `http://localhost:8000/soap?contactId=2` выполняет требование варианта на том же пути. Обе операции используют одну коллекцию контактов.

Этот HTTP DELETE не является SOAP-вызовом и не входит в SOAP binding WSDL. Его успешный ответ — HTTP 200 и XML `tns:DeleteContactResponse` по XSD без SOAP-конверта, `Content-Type: text/xml; charset=utf-8`. SOAPAction ему не нужен. Ошибки — XML `tns:ContactFault`: HTTP 400 для неверного параметра, 404 для отсутствующего контакта, 500 для внутреннего сбоя. JSON не используется.

Ошибки SOAP — HTTP 500 и `soapenv:Fault` с faultcode, faultstring и `detail/tns:ContactFault`. В detail — code и message по XSD. Неизвестный контакт: `soapenv:Client` и `CONTACT_NOT_FOUND`; неверный запрос: `soapenv:Client` и `INVALID_REQUEST`; внутренний сбой: `soapenv:Server` и `INTERNAL_ERROR`. Для 999 нужен Fault: операция обещает обязательный contact, которого нет в данных.

## Запросы curl

Выполняйте из `lesson1/variant7`, пока сервер запущен в другом терминале. На свежем сервере выполните команды по порядку. `-i` показывает HTTP-статус и заголовки; HTTP 500 для SOAP Fault здесь ожидаем.

Получить контакт 1 — HTTP 200:

```sh
curl -i -X POST http://localhost:8000/soap \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:contact-service#GetContact"' \
  --data-binary @requests/get-contact.xml
```

Получить контакт 2 — HTTP 200; амперсанд в названии компании экранируется как `&amp;`:

```sh
curl -i -X POST http://localhost:8000/soap \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:contact-service#GetContact"' \
  --data-binary @requests/get-contact-2.xml
```

Несуществующий контакт 999 — HTTP 500 и SOAP Fault `CONTACT_NOT_FOUND`:

```sh
curl -i -X POST http://localhost:8000/soap \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:contact-service#GetContact"' \
  --data-binary @requests/get-missing-contact.xml
```

Удалить контакт 1 через SOAP — HTTP 200, `contactId=1`, `deleted=true`:

```sh
curl -i -X POST http://localhost:8000/soap \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:contact-service#DeleteContact"' \
  --data-binary @requests/delete-contact.xml
```

Повторите первый запрос: теперь контакт 1 отсутствует, ответ — HTTP 500 и SOAP Fault.

DELETE-запрос по условию варианта — HTTP 200 и XML подтверждения удаления контакта 2:

```sh
curl -i -X DELETE 'http://localhost:8000/soap?contactId=2'
```

Повторите получение контакта 2: HTTP 500 и SOAP Fault. Повторите DELETE: HTTP 404 и XML `ContactFault`. Для восстановления исходных данных остановите сервер Ctrl+C и выполните `npm start`.

## Разбор ответа для защиты

Успешный GetContact(1) возвращает следующую структуру (сервер может выдавать XML без отступов):

```xml
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
  <soapenv:Body>
    <tns:GetContactResponse xmlns:tns="urn:contact-service">
      <tns:contact>
        <tns:id>1</tns:id>
        <tns:firstName>Иван</tns:firstName>
        <tns:lastName>Иванов</tns:lastName>
        <tns:email>ivan@example.com</tns:email>
        <tns:phone>+375291234567</tns:phone>
        <tns:company>БГУ</tns:company>
      </tns:contact>
    </tns:GetContactResponse>
  </soapenv:Body>
</soapenv:Envelope>
```

Envelope — SOAP-конверт. Body — полезная нагрузка. GetContactResponse — единственная обёртка ответа операции из WSDL. contact — сущность из шести полей по типу Contact; последовательность полей задаёт XSD sequence.

Для id 999 вместо GetContactResponse в Body приходит:

```xml
<soapenv:Fault xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
  <faultcode>soapenv:Client</faultcode>
  <faultstring>Contact with ID 999 not found.</faultstring>
  <detail>
    <tns:ContactFault xmlns:tns="urn:contact-service">
      <tns:code>CONTACT_NOT_FOUND</tns:code>
      <tns:message>Contact with ID 999 not found.</tns:message>
    </tns:ContactFault>
  </detail>
</soapenv:Fault>
```

Fault находится в namespace SOAP; его стандартные поля faultcode, faultstring и detail не квалифицированы. Прикладная ошибка ContactFault квалифицирована namespace сервиса и описана в WSDL. Client означает ошибку запроса/выбранного идентификатора, Server — внутренний сбой.

## Postman и автоматические проверки

Импортируйте `contacts.postman_collection.json` в Postman. Переменная `baseUrl` по умолчанию равна `http://localhost:8000`. Коллекция содержит девять запросов с SOAPAction, text/xml и проверками статусов; запускайте их по порядку на свежем сервере, поскольку они удаляют контакты 1 и 2.

```sh
npm test
```

Для тестов дополнительно нужны `curl` и `xmllint` в PATH (на этом Mac они доступны). Тесты сами запускают отдельные серверы на свободных локальных портах и останавливают их после проверок. XSD извлекается из WSDL во временную папку, реальные XML-ответы проверяются `xmllint --schema`.

Проверяются чтение шести полей, экранирование XML, 999, оба способа удаления, повторное чтение/удаление, некорректные идентификаторы, namespace и SOAPAction, повреждённый XML, лишние поля, внутренний Server Fault, получение WSDL и выполнение всех запросов Postman-коллекции через curl. Ошибочные запросы дополнительно проверяются на отсутствие удаления данных.

Результат фактического прогона: 22 теста пройдено, 0 ошибок. Серверы запускались локально, запросы выполнялись curl, ответы проверялись по XSD. Postman-приложение не запускалось; все девять запросов экспортированной коллекции выполнены через curl в тестах.

GetProduct и оба сценария SearchProducts из important.md относятся к исходному примеру товаров, а не к контракту контактов.
