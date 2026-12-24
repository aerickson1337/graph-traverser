# parcels

What the desk of a parcel company uses. `config.json` says where its graph is.

    go build -o parcels .
    ./parcels status P-20017        the status of a parcel, and its depot
    ./parcels sent 10021            how many parcels a customer has sent
    ./parcels waiting DEP-3         how many parcels are stored at a depot
    ./parcels load P-20017 VAN-12   puts a stored parcel on a van
    ./parcels import tuesday.csv    books the parcels in a file

Other programs use the same graph: the web shop, the app of the drivers, and the billing.
