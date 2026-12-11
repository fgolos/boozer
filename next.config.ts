import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
	allowedDevOrigins: [
		'emea300659',
		...(process.env.BOOZER_DEV_ORIGIN ? [process.env.BOOZER_DEV_ORIGIN] : []),
	],
}

export default nextConfig
