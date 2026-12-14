# Image filtering service

The service converts a public JPEG, PNG or BMP to a 256 by 256 greyscale JPEG at quality 60. Each request gets a separate temporary file, which the handler removes after sending the response.

## Deployed service

[Elastic Beanstalk endpoint](http://udagram-filter-dev.eba-sn3yfgeb.us-east-1.elasticbeanstalk.com/)

[Filter the sample kitten](http://udagram-filter-dev.eba-sn3yfgeb.us-east-1.elasticbeanstalk.com/filteredimage?image_url=https://upload.wikimedia.org/wikipedia/commons/b/bd/Golden_tabby_and_white_kitten_n01.jpg)

The sample link returns the filtered image directly in the browser. The [Elastic Beanstalk dashboard](deployment_screenshot/elastic-beanstalk.jpg) shows the environment, domain and running version `filter-56157b8-1214`. This release runs on Node.js 24 in `us-east-1`.

## Run locally

Use Node.js 22 or later. From the project root, run `npm ci` and `npm run dev`. The server listens on `PORT`, defaulting to 8082.

```sh
curl --fail --get http://localhost:8082/filteredimage \
  --data-urlencode 'image_url=https://upload.wikimedia.org/wikipedia/commons/b/bd/Golden_tabby_and_white_kitten_n01.jpg' \
  --output filtered.jpg
```

## HTTP interface

`GET /` returns a usage hint and serves as the health check. `GET /filteredimage` accepts one `image_url`. Encode the entire URL as a single query value, especially when it includes its own parameters. Use standard HTTP or HTTPS ports. The server follows up to three redirects.

| Status | Meaning |
| --- | --- |
| 200 | JPEG image returned |
| 400 | Missing, duplicate or invalid URL |
| 413 | More than 12 MiB or 12 megapixels |
| 422 | Content cannot be decoded as a supported image |
| 502 | Upstream request failed or exceeded the redirect limit |
| 504 | Download exceeded 20 seconds |

The handler checks the downloaded bytes because a filename alone cannot establish that the source is an image. Direct connections use a public address filter. If a forward proxy resolves hostnames, enforce the same destination restrictions at the proxy.

## AWS Elastic Beanstalk

The Node.js platform starts the service with `npm start`. Keep `package.json`, `package-lock.json` and `server.js` at the application root. Run `eb init` from this directory and select the Node.js 24 platform in `us-east-1`. For a first deployment, use `eb create udagram-filter-dev --single`. For subsequent releases, use `eb deploy udagram-filter-dev`. The application listens on the port assigned by the platform.

Starter project: [Udacity Full Stack Apps on AWS](https://github.com/udacity/cd12099-Full-Stack-Apps-AWS/tree/main/project%20starter%20code). The Express routes and image utility live under `src/`. The root entry point starts the listener.
