"use strict"

const http = require("node:http")
const fs = require("node:fs")
const path = require("node:path")
const { SaxesParser } = require("saxes")

const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/"
const CONTACT_NS = "urn:contact-service"
const XMLNS_NS = "http://www.w3.org/2000/xmlns/"
const wsdl = fs.readFileSync(path.join(__dirname, "service.wsdl"), "utf8")
const initialContacts = [
  {
    id: 1,
    firstName: "Иван",
    lastName: "Иванов",
    email: "ivan@example.com",
    phone: "+375291234567",
    company: "БГУ",
  },
  {
    id: 2,
    firstName: "Анна",
    lastName: "Петрова",
    email: "anna@example.com",
    phone: "+375339876543",
    company: "Ромашка & Партнёры",
  },
]

class ServiceError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

function invalid(message) {
  throw new ServiceError("INVALID_REQUEST", message)
}

// Разбираем XML с учётом URI namespace, а не конкретного префикса.
function parseXml(xml) {
  const parser = new SaxesParser({ xmlns: true })
  const stack = []
  let root
  parser.on("doctype", () => invalid("DOCTYPE is not allowed in SOAP."))
  parser.on("processinginstruction", () =>
    invalid("Processing instructions are not allowed."),
  )
  parser.on("opentag", (tag) => {
    if (stack.length >= 16) invalid("XML nesting is too deep.")
    const node = { ...tag, children: [], text: "" }
    if (stack.length) stack.at(-1).children.push(node)
    else root = node
    stack.push(node)
  })
  const addText = (text) => {
    if (stack.length) stack.at(-1).text += text
  }
  parser.on("text", addText)
  parser.on("cdata", addText)
  parser.on("closetag", () => stack.pop())
  try {
    parser.write(xml).close()
  } catch (error) {
    if (error instanceof ServiceError) throw error
    invalid("Malformed XML.")
  }
  if (!root) invalid("XML document is empty.")
  return root
}

function isElement(node, local, uri) {
  return node && node.local === local && node.uri === uri
}

function noAttributes(node) {
  if (
    Object.values(node.attributes).some(
      (attribute) => attribute.uri !== XMLNS_NS,
    )
  ) {
    invalid(`Unexpected attribute on ${node.local}.`)
  }
}

function positiveId(value) {
  const text = typeof value === "string" ? value.trim() : ""
  // BigInt сохраняет точность xsd:positiveInteger, включая id больше MAX_SAFE_INTEGER.
  if (!/^\+?[0-9]+$/.test(text) || BigInt(text) <= 0n) {
    invalid("contactId must be a positive integer.")
  }
  return BigInt(text).toString()
}

function readSoapRequest(xml, soapAction) {
  const envelope = parseXml(xml)
  if (!isElement(envelope, "Envelope", SOAP_NS))
    invalid("Expected a SOAP 1.1 Envelope.")
  noAttributes(envelope)
  if (envelope.text.trim()) invalid("Unexpected text in Envelope.")
  const children = [...envelope.children]
  if (isElement(children[0], "Header", SOAP_NS)) {
    const header = children.shift()
    noAttributes(header)
    if (header.text.trim()) invalid("Unexpected text in Header.")
    for (const block of header.children) {
      if (!block.uri) invalid("SOAP header blocks must be namespace-qualified.")
      const mustUnderstand = Object.values(block.attributes).find(
        (attribute) =>
          attribute.uri === SOAP_NS && attribute.local === "mustUnderstand",
      )
      if (mustUnderstand && !["0", "1"].includes(mustUnderstand.value)) {
        invalid("mustUnderstand must be 0 or 1.")
      }
      const actor = Object.values(block.attributes).find(
        (attribute) => attribute.uri === SOAP_NS && attribute.local === "actor",
      )
      if (
        mustUnderstand?.value === "1" &&
        (!actor || actor.value === `${SOAP_NS}actor/next`)
      ) {
        throw new ServiceError(
          "MUST_UNDERSTAND",
          "Unsupported mandatory SOAP header.",
        )
      }
    }
  }
  if (children.length !== 1 || !isElement(children[0], "Body", SOAP_NS)) {
    invalid("Envelope must contain exactly one Body after the optional Header.")
  }
  const body = children[0]
  noAttributes(body)
  if (body.text.trim() || body.children.length !== 1)
    invalid("Body must contain one request.")
  const request = body.children[0]
  const operations = {
    GetContactRequest: "GetContact",
    DeleteContactRequest: "DeleteContact",
  }
  const operation =
    Object.hasOwn(operations, request.local) && operations[request.local]
  if (request.uri !== CONTACT_NS || !operation)
    invalid("Unknown request or namespace.")
  const action =
    typeof soapAction === "string"
      ? soapAction.trim().replace(/^"(.*)"$/, "$1")
      : ""
  if (action !== `${CONTACT_NS}#${operation}`)
    invalid("SOAPAction does not match the request.")
  noAttributes(request)
  if (request.text.trim() || request.children.length !== 1)
    invalid("Expected only contactId.")
  const id = request.children[0]
  if (!isElement(id, "contactId", CONTACT_NS) || id.children.length)
    invalid("Invalid contactId element.")
  noAttributes(id)
  return { operation, contactId: positiveId(id.text) }
}

function escapeXml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char],
  )
}

function fieldsXml(object) {
  return Object.entries(object)
    .map(([name, value]) => `<tns:${name}>${escapeXml(value)}</tns:${name}>`)
    .join("")
}

function payloadXml(name, content) {
  return `<tns:${name} xmlns:tns="${CONTACT_NS}">${content}</tns:${name}>`
}

function envelopeXml(content) {
  return `<soapenv:Envelope xmlns:soapenv="${SOAP_NS}"><soapenv:Body>${content}</soapenv:Body></soapenv:Envelope>`
}

function sendXml(res, status, xml) {
  res.writeHead(status, { "Content-Type": "text/xml; charset=utf-8" })
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n`)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) invalid("Request body exceeds 1 MiB.")
    chunks.push(chunk)
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    )
  } catch {
    invalid("Request body must be valid UTF-8.")
  }
}

function createServer({ contacts = initialContacts } = {}) {
  // Отдельная коллекция на каждый запуск сервера; Get и оба Delete используют её совместно.
  const store = new Map(
    contacts.map((contact) => [String(contact.id), { ...contact }]),
  )
  function getContact(id) {
    const contact = store.get(id)
    if (!contact)
      throw new ServiceError(
        "CONTACT_NOT_FOUND",
        `Contact with ID ${id} not found.`,
        404,
      )
    return contact
  }
  const operations = {
    GetContact(id) {
      return payloadXml(
        "GetContactResponse",
        `<tns:contact>${fieldsXml(getContact(id))}</tns:contact>`,
      )
    },
    DeleteContact(id) {
      getContact(id)
      store.delete(id)
      return payloadXml(
        "DeleteContactResponse",
        fieldsXml({ contactId: id, deleted: true }),
      )
    },
  }

  return http.createServer(async (req, res) => {
    const isSoap = req.method !== "DELETE"
    try {
      const url = new URL(req.url, "http://localhost")
      if (url.pathname !== "/soap") {
        throw new ServiceError("NOT_FOUND", "Use /soap.", 404)
      }
      if (req.method === "GET" && url.search === "?wsdl") {
        res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" })
        res.end(wsdl)
        return
      }
      if (req.method === "DELETE") {
        const entries = [...url.searchParams.entries()]
        if (entries.length !== 1 || entries[0][0] !== "contactId")
          invalid("Expected one contactId query parameter.")
        sendXml(res, 200, operations.DeleteContact(positiveId(entries[0][1])))
        return
      }
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST, DELETE, GET")
        throw new ServiceError(
          "METHOD_NOT_ALLOWED",
          "Use POST for SOAP or DELETE for HTTP deletion.",
          405,
        )
      }
      if (url.search) invalid("SOAP POST does not accept query parameters.")
      if (!/^text\/xml(?:\s*;|\s*$)/i.test(req.headers["content-type"] || "")) {
        invalid("Content-Type must be text/xml; charset=utf-8.")
      }
      const { operation, contactId } = readSoapRequest(
        await readBody(req),
        req.headers.soapaction,
      )
      sendXml(res, 200, envelopeXml(operations[operation](contactId)))
    } catch (error) {
      const known = error instanceof ServiceError
      const code = known ? error.code : "INTERNAL_ERROR"
      const message = known ? error.message : "Internal server error."
      if (!known) console.error(error)
      const detail = payloadXml("ContactFault", fieldsXml({ code, message }))
      if (isSoap) {
        const faultcode =
          code === "MUST_UNDERSTAND"
            ? "MustUnderstand"
            : known
              ? "Client"
              : "Server"
        const fault = `<soapenv:Fault><faultcode>soapenv:${faultcode}</faultcode><faultstring>${escapeXml(message)}</faultstring><detail>${detail}</detail></soapenv:Fault>`
        sendXml(
          res,
          [404, 405].includes(error.status) && code !== "CONTACT_NOT_FOUND"
            ? error.status
            : 500,
          envelopeXml(fault),
        )
      } else {
        sendXml(res, known ? error.status : 500, detail)
      }
    }
  })
}

if (require.main === module) {
  const server = createServer()
  server.on("error", (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  server.listen(Number(process.env.PORT || 8000), "127.0.0.1", () => {
    console.log(
      `ContactService: http://localhost:${server.address().port}/soap`,
    )
    console.log(
      "WSDL: добавьте ?wsdl. Данные хранятся в памяти до перезапуска.",
    )
  })
}

module.exports = { createServer, parseXml }
