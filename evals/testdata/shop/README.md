# shop

The order desk of a tea shop. `config.json` says where its graph is.

    go build -o shop .
    ./shop order "Ada Moss" Assam 2   sells 2 packs of Assam, and prints the number of the order
    ./shop cancel T-1007              removes an order
    ./shop history "Ada Moss"         the numbers of a customer's orders
    ./shop customer 104               the name of the customer with an id
    ./shop carrier T-1007             who ships an order
    ./shop shipped-to Norway          how many orders go to a country
    ./shop low-stock 10               the teas of which fewer than 10 packs are left
    ./shop stock-value                the prices of all teas, added up
