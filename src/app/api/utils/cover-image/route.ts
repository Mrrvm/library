import { NextRequest, NextResponse } from 'next/server';
import { getGoogleDriveClient } from '@/lib/googleDrive';
import { auth } from '../../auth/[...nextauth]/route';

export async function GET(request: NextRequest) {
    const fileId = request.nextUrl.searchParams.get('fileId');
    if (!fileId) {
        return new NextResponse('Missing fileId', { status: 400 });
    }

    try {
        const session = await auth();

        // Build an ordered list of Drive clients to try. The user's own client is
        // preferred (when logged in) so their quota/permissions are used, but we fall
        // back to the service account for covers the user cannot access (covers are
        // owned by whichever account uploaded them, which may differ from the viewer).
        const clients: any[] = [];
        if (session) {
            try {
                clients.push(await getGoogleDriveClient(true));
            } catch (e) {
                console.warn('User Drive client failed, will use service account', e);
            }
        }
        clients.push(await getGoogleDriveClient(false));

        let lastError: unknown = null;
        for (const drive of clients) {
            try {
                const response = await drive.files.get(
                    { fileId, alt: 'media' },
                    { responseType: 'arraybuffer' }
                );
                // response.data is an ArrayBuffer; cast it to avoid TypeScript errors
                const buffer = Buffer.from(response.data as ArrayBuffer);
                const contentType = response.headers['content-type'] || 'image/jpeg';
                return new NextResponse(buffer, {
                    headers: {
                        'Content-Type': contentType,
                        'Cache-Control': 'public, max-age=86400',
                    },
                });
            } catch (err) {
                lastError = err;
                console.warn('Cover fetch failed with a Drive client, trying next:', (err as Error)?.message);
            }
        }

        console.error('Failed to fetch cover image with all clients:', lastError);
        return new NextResponse('Image not found', { status: 404 });
    } catch (error) {
        console.error('Failed to fetch cover image:', error);
        return new NextResponse('Image not found', { status: 404 });
    }
}