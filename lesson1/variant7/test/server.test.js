"use strict"

const { test, after } = require("node:test")
const assert = require("node:assert/strict")
const { once } = require("node:events")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { createServer, parseXml } = require("../server")
const exec = promisify(execFile)
const root = path.join(__dirname, "..")
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "soap-contacts-"))
after(() => fs.rmSync(temp, { recursive: true, force: true }))
const wsdl = fs.readFileSync(path.join(root, "service.wsdl"), "utf8")
const schema = wsdl
  .match(/<xsd:schema[\s\S]*?<\/xsd:schema>/)[0]
  .replace(
    "<xsd:schema",
    '<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:tns="urn:contact-service"',
  )
const schemaPath = path.join(temp, "contacts.xsd")
fs.writeFileSync(schemaPath, schema)
let responseNumber = 0

function fixture(name) {
  return fs.readFileSync(path.join(root, "requests", `${name}.xml`), "utf8")
}

async function withServer(run, options) {
  const server = createServer(options)
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
}

async function request(
  base,
  {
    method = "POST",
    xml = fixture("get-contact"),
    action = "urn:contact-service#GetContact",
    contentType = "text/xml; charset=utf-8",
    url = "/soap",
  } = {},
) {
  const args = [
    "--silent",
    "--show-error",
    "--max-time",
    "5",
    "--request",
    method,
    "--write-out",
    "\n%{http_code}\n%{content_type}",
    `${base}${url}`,
  ]
  if (method === "POST") {
    args.push("--header", `Content-Type: ${contentType}`, "--data-binary", xml)
    if (action !== null) args.push("--header", `SOAPAction: "${action}"`)
  }
  const { stdout } = await exec("curl", args)
  const lines = stdout.trimEnd().split("\n")
  const type = lines.pop()
  const status = Number(lines.pop())
  const body = lines.join("\n")
  assert.match(type, /^text\/xml; charset=utf-8$/)
  parseXml(body) // Каждый ответ обязан быть корректным XML.
  return { status, body }
}

async function validatePayload(body, name) {
  const payload = body.match(
    new RegExp(`<tns:${name}\\b[\\s\\S]*?<\\/tns:${name}>`),
  )
  assert.ok(payload, `Expected ${name}`)
  const file = path.join(temp, `${responseNumber++}.xml`)
  fs.writeFileSync(file, payload[0])
  await exec("xmllint", ["--noout", "--schema", schemaPath, file])
  return parseXml(payload[0])
}

async function assertFault(
  response,
  code = "INVALID_REQUEST",
  faultcode = "Client",
) {
  assert.equal(response.status, 500)
  const envelope = parseXml(response.body)
  assert.equal(envelope.uri, "http://schemas.xmlsoap.org/soap/envelope/")
  const fault = envelope.children[0].children[0]
  assert.equal(fault.local, "Fault")
  assert.equal(fault.uri, envelope.uri)
  assert.equal(fault.children[0].text, `soapenv:${faultcode}`)
  const detail = await validatePayload(response.body, "ContactFault")
  assert.equal(detail.children[0].text, code)
}

test("curl: GetContact возвращает шесть полей по XSD без двойной обёртки", async () => {
  await withServer(async (base) => {
    const response = await request(base)
    assert.equal(response.status, 200)
    const payload = await validatePayload(response.body, "GetContactResponse")
    assert.equal(payload.children.length, 1)
    const contact = payload.children[0]
    assert.deepEqual(
      contact.children.map((field) => field.local),
      ["id", "firstName", "lastName", "email", "phone", "company"],
    )
    assert.equal(contact.children[1].text, "Иван")
    const second = await request(base, { xml: fixture("get-contact-2") })
    await validatePayload(second.body, "GetContactResponse")
    assert.match(second.body, /Ромашка &amp; Партнёры/)
  })
})

test("curl: 999 и большое целое дают CONTACT_NOT_FOUND", async () => {
  await withServer(async (base) => {
    await assertFault(
      await request(base, { xml: fixture("get-missing-contact") }),
      "CONTACT_NOT_FOUND",
    )
    await assertFault(
      await request(base, {
        xml: fixture("get-contact").replace(">1<", ">9007199254740993<"),
      }),
      "CONTACT_NOT_FOUND",
    )
  })
})

test("curl: SOAP DeleteContact удаляет контакт, повторное чтение и удаление дают Fault", async () => {
  await withServer(async (base) => {
    const options = {
      xml: fixture("delete-contact"),
      action: "urn:contact-service#DeleteContact",
    }
    const response = await request(base, options)
    assert.equal(response.status, 200)
    const payload = await validatePayload(
      response.body,
      "DeleteContactResponse",
    )
    assert.deepEqual(
      payload.children.map((node) => node.text),
      ["1", "true"],
    )
    await assertFault(await request(base), "CONTACT_NOT_FOUND")
    await assertFault(await request(base, options), "CONTACT_NOT_FOUND")
  })
})

test("curl: HTTP DELETE изменяет ту же коллекцию, возвращает XML и HTTP 404 при повторе", async () => {
  await withServer(async (base) => {
    const options = { method: "DELETE", url: "/soap?contactId=2" }
    const response = await request(base, options)
    assert.equal(response.status, 200)
    assert.equal(parseXml(response.body).local, "DeleteContactResponse")
    await validatePayload(response.body, "DeleteContactResponse")
    await assertFault(
      await request(base, { xml: fixture("get-contact-2") }),
      "CONTACT_NOT_FOUND",
    )
    const repeated = await request(base, options)
    assert.equal(repeated.status, 404)
    await validatePayload(repeated.body, "ContactFault")
    const missing = await request(base, {
      method: "DELETE",
      url: "/soap?contactId=999",
    })
    assert.equal(missing.status, 404)
  })
})

const invalidRequests = [
  ["нулевой id", { xml: fixture("get-contact").replace(">1<", ">0<") }],
  ["отрицательный id", { xml: fixture("get-contact").replace(">1<", ">-1<") }],
  ["дробный id", { xml: fixture("get-contact").replace(">1<", ">1.5<") }],
  ["пустой id", { xml: fixture("get-contact").replace(">1<", "><") }],
  [
    "неверный namespace",
    {
      xml: fixture("delete-contact").replace(
        "urn:contact-service",
        "urn:wrong",
      ),
      action: "urn:contact-service#DeleteContact",
    },
  ],
  ["неверный SOAPAction", { xml: fixture("delete-contact") }],
  ["отсутствующий SOAPAction", { action: null }],
  ["повреждённый XML", { xml: fixture("get-contact").slice(0, -20) }],
  ["JSON Content-Type", { contentType: "application/json" }],
  [
    "лишнее поле",
    {
      xml: fixture("get-contact").replace(
        "</tns:contactId>",
        "</tns:contactId><tns:extra>1</tns:extra>",
      ),
    },
  ],
  [
    "поле без namespace",
    { xml: fixture("get-contact").replaceAll("tns:contactId", "contactId") },
  ],
  [
    "неподдерживаемый xsi:nil",
    {
      xml: fixture("get-contact").replace(
        "<tns:contactId>",
        '<tns:contactId xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true">',
      ),
    },
  ],
  [
    "DOCTYPE",
    {
      xml: fixture("get-contact").replace(
        "<soapenv:Envelope",
        "<!DOCTYPE data><soapenv:Envelope",
      ),
    },
  ],
]
for (const [name, options] of invalidRequests) {
  test(`curl: ${name} → Fault; контакт остаётся доступен`, async () => {
    await withServer(async (base) => {
      await assertFault(await request(base, options))
      assert.equal((await request(base)).status, 200)
    })
  })
}

test("curl: URI namespace важнее префикса; +001 является допустимым id", async () => {
  await withServer(async (base) => {
    const xml = fixture("get-contact")
      .replaceAll("soapenv", "s")
      .replaceAll("tns", "c")
      .replace(">1<", ">+001<")
    const response = await request(base, { xml })
    assert.equal(response.status, 200)
    await validatePayload(response.body, "GetContactResponse")
  })
})

test("curl: HTTP DELETE с неверными/повторными параметрами не удаляет контакт", async () => {
  await withServer(async (base) => {
    for (const url of [
      "/soap",
      "/soap?contactId=0",
      "/soap?contactId=abc",
      "/soap?contactId=1&contactId=2",
    ]) {
      const response = await request(base, { method: "DELETE", url })
      assert.equal(response.status, 400)
      await validatePayload(response.body, "ContactFault")
    }
    assert.equal((await request(base)).status, 200)
  })
})

test("curl: WSDL доступен на том же пути и совпадает с файлом", async () => {
  await withServer(async (base) => {
    const response = await request(base, { method: "GET", url: "/soap?wsdl" })
    assert.equal(response.status, 200)
    assert.equal(response.body, wsdl)
  })
})

test("curl: внутренняя ошибка возвращает Server Fault без утечки деталей", async () => {
  const company = {
    toString() {
      throw new Error("Simulated storage failure")
    },
  }
  const originalError = console.error
  console.error = () => {}
  try {
    await withServer(
      async (base) => {
        const response = await request(base)
        await assertFault(response, "INTERNAL_ERROR", "Server")
        assert.doesNotMatch(response.body, /Simulated storage failure/)
      },
      {
        contacts: [
          {
            id: 1,
            firstName: "Test",
            lastName: "Test",
            email: "test@example.com",
            phone: "+375",
            company,
          },
        ],
      },
    )
  } finally {
    console.error = originalError
  }
})

test("curl: все запросы Postman-коллекции выполняются по порядку", async () => {
  const collection = JSON.parse(
    fs.readFileSync(
      path.join(root, "contacts.postman_collection.json"),
      "utf8",
    ),
  )
  await withServer(async (base) => {
    for (const item of collection.item) {
      const requestData = item.request
      const header = (name) =>
        requestData.header.find((entry) => entry.key === name)?.value
      const response = await request(base, {
        method: requestData.method,
        url: requestData.url.replace("{{baseUrl}}", ""),
        xml: requestData.body?.raw,
        action: header("SOAPAction")?.replaceAll('"', ""),
        contentType: header("Content-Type"),
      })
      const expectedStatus = Number(
        item.event[0].script.exec[0].match(/HTTP (\d+)/)[1],
      )
      assert.equal(response.status, expectedStatus, item.name)
      const payloadName =
        response.status >= 400
          ? "ContactFault"
          : requestData.method === "DELETE" ||
              header("SOAPAction").includes("DeleteContact")
            ? "DeleteContactResponse"
            : "GetContactResponse"
      await validatePayload(response.body, payloadName)
    }
  })
})
