const express = require('express');
const soap = require('soap');
const fs = require('fs');
const path = require('path');
const http = require('http');

const app = express();
app.use(express.raw({ type: 'text/xml', limit: '1mb' }));

const products = {
  1: { 
    id: 1,
    name: "Laptop",
    category: "Electronics",
    price: 45000.00,
    inStock: true,
    description: "15.6, 8 GB RAM, 256 GB SSD"
  },
  2: { 
    id: 2, 
    name: "Smartphone", 
    category: "Electronics", 
    price: 25000.00, 
    inStock: true, 
    description: "6.4, 128 GB" 
  },
  3: { 
    id: 3, 
    name: "Coffee machine", 
    category: "Household appliances", 
    price: 32000.00, 
    inStock: false, 
    description: "Automatic coffee machine with cappuccino maker" 
  },
  4: { 
    id: 4, 
    name: "T-shirt", 
    category: "Cloth", 
    price: 1500.00, 
    inStock: true, 
    description: "100% cotton, one size fits all" 
  }
};

const wsdlPath = path.join(__dirname, 'service.wsdl');
const wsdl = fs.readFileSync(wsdlPath, 'utf8');

const service = {
  ProductService: {
    ProductPort: {
      GetProduct: function(args, callback) {
        try {
          const productId = args.productId;
          const product = products[productId];

          if (!product) {
            const fault = {
              Fault: {
                faultcode: '404',
                faultstring: `Product with ID ${productId} not found`
              }
            };
            return callback(fault);
          }

          const response = {
            GetProductResponse: {
              product: product
            }
          };
          callback(null, response);
        } catch (error) {
          callback({
            Fault: {
              faultcode: '500',
              faultstring: error.message
            }
          });
        }
      },

      SearchProducts: function(args, callback) {
        try {
          const { category, minPrice, maxPrice, inStockOnly } = args;
          
          let filteredProducts = Object.values(products);
          
          if (category) {
            filteredProducts = filteredProducts.filter(p => 
              p.category.toLowerCase().includes(category.toLowerCase()));
          }
          
          if (minPrice) {
            filteredProducts = filteredProducts.filter(p => p.price >= minPrice);
          }
          
          if (maxPrice) {
            filteredProducts = filteredProducts.filter(p => p.price <= maxPrice);
          }
          
          if (inStockOnly) {
            filteredProducts = filteredProducts.filter(p => p.inStock);
          }
          
          const searchResults = filteredProducts.map(p => ({
            id: p.id,
            name: p.name,
            price: p.price
          }));
          
          const response = {
            SearchProductsResponse: {
              products: searchResults
            }
          };
          
          callback(null, response);
        } catch (error) {
          callback({
            Fault: {
              faultcode: '500',
              faultstring: error.message
            }
          });
        }
      }
    }
  }
};

const server = http.createServer(app).listen(8000, function() {
  console.log('Server running at http://localhost:8000');
  soap.listen(server, '/soap', service, wsdl);
});

app.get('/wsdl', (req, res) => {
  res.header('Content-Type', 'text/xml');
  res.send(wsdl);
});

server.on('error', (err) => {
  console.error('Server error:', err);
});