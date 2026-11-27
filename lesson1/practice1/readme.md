npm i
node server.js

(POST) http://localhost:8000/soap

curl -X POST http://localhost:8000/soap \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H "SOAPAction: \"urn:product-service#GetProduct\"" \
  -d '<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:tns="urn:product-service">
   <soapenv:Header/>
   <soapenv:Body>
      <tns:GetProductRequest>
         <tns:productId>1</tns:productId>
      </tns:GetProductRequest>
   </soapenv:Body>
</soapenv:Envelope>'


curl -X POST http://localhost:8000/soap \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H "SOAPAction: \"urn:product-service#SearchProducts\"" \
  -d '<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:tns="urn:product-service">
  <soapenv:Header/>
  <soapenv:Body>
    <tns:SearchProductsRequest>
      <tns:category>Electronics</tns:category>
      <tns:maxPrice>30000.00</tns:maxPrice>
      <tns:inStockOnly>true</tns:inStockOnly>
    </tns:SearchProductsRequest>
  </soapenv:Body>
</soapenv:Envelope>'

curl -X POST http://localhost:8000/soap \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H "SOAPAction: \"urn:product-service#GetProduct\"" \
  -d '<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:urn="urn:product-service">
   <soapenv:Header/>
   <soapenv:Body>
      <urn:GetProductRequest>
         <urn:productId>999</urn:productId>
      </urn:GetProductRequest>
   </soapenv:Body>
</soapenv:Envelope>'
