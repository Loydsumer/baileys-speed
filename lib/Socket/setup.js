/*
 * Spider 🕷 — custom distribution and current modifications.
 * Bot names: _~*spider🕷*~_ | 𝑺𝒑𝒊𝒅𝒆𝒓 | 𝕾𝖕𝖎𝖉𝖊𝖗 | 𝗦𝗽𝗶𝗱𝗲𝗿 | 𝐒𝐩𝐢𝐝𝐞𝐫 | Ｓｐｉｄｅｒ
 * Developer: 𝖍𝖆𝖎𝖙𝖍𝖆𝖒 — 201125166486
 * Channel: https://whatsapp.com/channel/0029Vb8QIpSJ3juu0VHRyU0v
 * Channel JID: 120363410090342500@newsletter
 * Project: https://github.com/dwhhhg8-code/NAGUMO-BOT
 * Copyright (c) 2026 𝖍𝖆𝖎𝖙𝖍𝖆𝖒, for original Spider contributions.
 * Based on Baileys; original and third-party rights remain with their owners.
 * Historical credits and attribution: see NOTICE in the package root.
 */
const WAProto = require('../../WAProto').proto;
const crypto = require('crypto');
const Utils_1 = require("../Utils");
const { isJidGroup } = require('../WABinary');

class yaoii {
    constructor(utils, waUploadToServer, relayMessageFn, userJid) {
        this.userJid = userJid;
        this.utils = utils;
        this.relayMessage = relayMessageFn
        this.waUploadToServer = waUploadToServer;
        this.bail = {
            generateWAMessageContent: this.utils.generateWAMessageContent || Utils_1.generateWAMessageContent,
            generateMessageID: Utils_1.generateMessageID,
            getContentType: (msg) => Object.keys(msg.message || {})[0]
        };
    }

    detectType(content) {
        if (!content || typeof content !== 'object') return null;
        if (content.requestPaymentMessage) return 'PAYMENT';
        if (content.productMessage) return 'PRODUCT';
        if (content.interactiveMessage) return 'INTERACTIVE';
        if (content.albumMessage) return 'ALBUM';
        if (content.eventMessage) return 'EVENT';
        if (content.pollResultMessage) return 'POLL_RESULT';
        if (content.listMessage) return 'LIST';
        if (content.groupStatusMessage) return 'GROUP_STORY';
        if (content.groupStoryMessage) return 'GROUP_STORY';
        return null;
    }

    async handlePayment(content, quoted) {
        const data = content.requestPaymentMessage;
        let notes = {};

        if (data.sticker?.stickerMessage) {
            notes = {
                stickerMessage: {
                    ...data.sticker.stickerMessage,
                    contextInfo: {
                        stanzaId: quoted?.key?.id,
                        participant: quoted?.key?.participant || content.sender,
                        quotedMessage: quoted?.message
                    }
                }
            };
        } else if (data.note) {
            notes = {
                extendedTextMessage: {
                    text: data.note,
                    contextInfo: {
                        stanzaId: quoted?.key?.id,
                        participant: quoted?.key?.participant || content.sender,
                        quotedMessage: quoted?.message
                    }
                }
            };
        }

        return {
            requestPaymentMessage: WAProto.Message.RequestPaymentMessage.fromObject({
                expiryTimestamp: data.expiry || 0,
                amount1000: data.amount || 0,
                currencyCodeIso4217: data.currency || "IDR",
                requestFrom: data.from || "0@s.whatsapp.net",
                noteMessage: notes,
                background: data.background ?? {
                    id: "DEFAULT",
                    placeholderArgb: 0xFFF0F0F0
                }
            })
        };
    }

    async handleProduct(content, jid, quoted) {
        const {
            title,
            description,
            thumbnail,
            productId,
            retailerId,
            url,
            body = "",
            footer = "",
            buttons = [],
            priceAmount1000 = null,
            currencyCode = "IDR"
        } = content.productMessage;

        let productImage;

        if (Buffer.isBuffer(thumbnail)) {
            const { imageMessage } = await this.utils.generateWAMessageContent(
                { image: thumbnail },
                { upload: this.waUploadToServer }
            );
            productImage = imageMessage;
        } else if (thumbnail && typeof thumbnail === 'object' && thumbnail.url) {
            const { imageMessage } = await this.utils.generateWAMessageContent(
                { image: { url: thumbnail.url }},
                { upload: this.waUploadToServer }
            );
            productImage = imageMessage;
        }

        return {
            viewOnceMessage: {
                message: {
                    interactiveMessage: {
                        body: { text: body },
                        footer: { text: footer },
                        header: {
                            title,
                            hasMediaAttachment: true,
                            productMessage: {
                                product: {
                                    productImage,
                                    productId,
                                    title,
                                    description,
                                    currencyCode,
                                    priceAmount1000,
                                    retailerId,
                                    url,
                                    productImageCount: 1
                                },
                                businessOwnerJid: "0@s.whatsapp.net"
                            }
                        },
                        nativeFlowMessage: { buttons }
                    }
                }
            }
        };
    }

    async handleInteractive(content, jid, quoted) {
        const {
            title,
            footer,
            thumbnail,
            image,
            video,
            document,
            mimetype,
            fileName,
            jpegThumbnail,
            contextInfo,
            externalAdReply,
            buttons = [],
            nativeFlowMessage,
            header
        } = content.interactiveMessage;

        let media = null;
        let mediaType = null;

        const getMediaPayload = (mediaData, type) => {
            if (typeof mediaData === 'string') return { [type]: { url: mediaData } };
            if (mediaData && typeof mediaData === 'object' && mediaData.url) {
                return { [type]: { url: mediaData.url } };
            }
            return { [type]: mediaData };
        };

        if (thumbnail) {
            media = await this.utils.prepareWAMessageMedia(
                getMediaPayload(thumbnail, 'image'),
                { upload: this.waUploadToServer }
            );
            mediaType = 'image';
        } else if (image) {
            media = await this.utils.prepareWAMessageMedia(
                getMediaPayload(image, 'image'),
                { upload: this.waUploadToServer }
            );
            mediaType = 'image';
        } else if (video) {
            media = await this.utils.prepareWAMessageMedia(
                getMediaPayload(video, 'video'),
                { upload: this.waUploadToServer }
            );
            mediaType = 'video';
        } else if (document) {
            let documentPayload = getMediaPayload(document, 'document');

            if (jpegThumbnail) {
                documentPayload.jpegThumbnail = jpegThumbnail;
            }

            media = await this.utils.prepareWAMessageMedia(
                documentPayload,
                { upload: this.waUploadToServer }
            );

            if (fileName) {
                media.documentMessage.fileName = fileName;
            }
            if (mimetype) {
                media.documentMessage.mimetype = mimetype;
            }
            mediaType = 'document';
        }

        let interactiveMessage = {
            body: { text: title || "" },
            footer: { text: footer || "" }
        };

        if (buttons && buttons.length > 0) {
            interactiveMessage.nativeFlowMessage = {
                buttons: buttons
            };

            if (nativeFlowMessage) {
                interactiveMessage.nativeFlowMessage = {
                    ...interactiveMessage.nativeFlowMessage,
                    ...nativeFlowMessage
                };
            }
        } else if (nativeFlowMessage) {
            interactiveMessage.nativeFlowMessage = nativeFlowMessage;
        }

        if (media) {
            interactiveMessage.header = {
                title: header || "",
                hasMediaAttachment: true,
                ...media
            };
        } else {
            interactiveMessage.header = {
                title: header || "",
                hasMediaAttachment: false
            };
        }

        let finalContextInfo = {};

        const inputContextInfo = contextInfo || {};
        if (quoted) {
            inputContextInfo.stanzaId = quoted.key.id;
            inputContextInfo.participant = quoted.key.participant || quoted.key.remoteJid;
            inputContextInfo.quotedMessage = quoted.message;
        }

        if (Object.keys(inputContextInfo).length > 0) {
            finalContextInfo = {
                mentionedJid: inputContextInfo.mentionedJid || [],
                forwardingScore: inputContextInfo.forwardingScore || 0,
                isForwarded: inputContextInfo.isForwarded || false,
                ...inputContextInfo
            };
        }

        if (externalAdReply) {
            finalContextInfo.externalAdReply = {
                title: externalAdReply.title || "",
                body: externalAdReply.body || "",
                mediaType: externalAdReply.mediaType || 1,
                thumbnailUrl: externalAdReply.thumbnailUrl || "",
                mediaUrl: externalAdReply.mediaUrl || "",
                sourceUrl: externalAdReply.sourceUrl || "",
                showAdAttribution: externalAdReply.showAdAttribution || false,
                renderLargerThumbnail: externalAdReply.renderLargerThumbnail || false,
                ...externalAdReply
            };
        }

        if (Object.keys(finalContextInfo).length > 0) {
            interactiveMessage.contextInfo = finalContextInfo;
        }

        return {
            interactiveMessage: interactiveMessage
        };
    }

    async handleAlbum(content, jid, quoted) {
        const array = content.albumMessage;
        if (!Array.isArray(array) || array.length === 0 || array.some(item => !item || typeof item !== 'object' || (!item.image && !item.video) || (item.image && item.video))) {
            throw new Error('albumMessage must be a non-empty array of image or video messages');
        }
        const album = await this.utils.generateWAMessageFromContent(jid, {
            messageContextInfo: {
                messageSecret: crypto.randomBytes(32),
            },
            albumMessage: {
                expectedImageCount: array.filter((a) => Object.prototype.hasOwnProperty.call(a, "image")).length,
                expectedVideoCount: array.filter((a) => Object.prototype.hasOwnProperty.call(a, "video")).length,
            },
        }, {
            userJid: this.userJid,
            quoted,
            upload: this.waUploadToServer
        });

        await this.relayMessage(jid, album.message, {
            messageId: album.key.id,
        });

        for (let content of array) {
            const img = await this.utils.generateWAMessage(jid, content, {
                upload: this.waUploadToServer,
                userJid: this.userJid,
            });

            img.message.messageContextInfo = {
                messageSecret: crypto.randomBytes(32),
                messageAssociation: {
                    associationType: 1,
                    parentMessageKey: album.key,
                },
            };

            await this.relayMessage(jid, img.message, {
                messageId: img.key.id,
                quoted: {
                    key: {
                        remoteJid: album.key.remoteJid,
                        id: album.key.id,
                        fromMe: true,
                        participant: this.userJid,
                    },
                    message: album.message,
                },
            });
        }
        return album;
    }

    async handleEvent(content, jid, quoted) {
        const data = content.eventMessage;
        const startTime = Number(data.startTime ?? Math.floor(Date.now() / 1000));
        const endTime = Number(data.endTime ?? startTime + 3600);
        if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) {
            throw new Error('Event times must be valid Unix timestamps in seconds, with endTime >= startTime');
        }
        const msg = this.utils.generateWAMessageFromContent(jid, {
            eventMessage: { ...data, startTime, endTime }
        }, { quoted, userJid: this.userJid });
        await this.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;
    }

    async handlePollResult(content, jid, quoted) {
        const pollData = content.pollResultMessage;
        if (!pollData || !Array.isArray(pollData.pollVotes) || pollData.pollVotes.some(vote => !vote || typeof vote.optionName !== 'string' || !/^\d+$/.test(String(vote.optionVoteCount)))) {
            throw new Error('pollResultMessage.pollVotes must contain optionName and non-negative optionVoteCount');
        }

        const msg = await this.utils.generateWAMessageFromContent(jid, {
            pollResultSnapshotMessage: {
                name: pollData.name,
                pollVotes: pollData.pollVotes.map(vote => ({
                    optionName: vote.optionName,
                    optionVoteCount: typeof vote.optionVoteCount === 'number'
                    ? vote.optionVoteCount.toString()
                    : vote.optionVoteCount
                }))
            }
        }, {
            userJid: this.userJid,
            quoted
        });

        await this.relayMessage(jid, msg.message, {
            messageId: msg.key.id
        });

        return msg;
    }

    async handleList(content, jid, quoted) {
        const data = content.listMessage;
        if (!data || !Array.isArray(data.sections) || data.sections.length === 0 || data.sections.some(section => !section || !Array.isArray(section.rows) || section.rows.some(row => !row || typeof row.title !== 'string'))) {
            throw new Error('listMessage.sections must contain sections with valid rows');
        }

        const listMessagePayload = WAProto.Message.ListMessage.fromObject({
            title: data.title || '',
            description: data.description || '',
            buttonText: data.buttonText || 'Pilih',
            sections: data.sections.map(section => ({
                title: section.title,
                rows: section.rows.map(row => ({
                    rowId: row.rowId || this.utils.generateMessageID(),
                    title: row.title,
                    description: row.description || ''
                }))
            })),
            listType: data.listType || 1,
            footerText: data.footer || ''
        });

        const listContent = {
            listMessage: listMessagePayload
        };

        const contextInfo = { ...data.contextInfo };

        if (quoted) {
            contextInfo.stanzaId = quoted.key.id;
            contextInfo.participant = quoted.key.participant || quoted.key.remoteJid;
            contextInfo.quotedMessage = quoted.message;
        }

        if (Object.keys(contextInfo).length > 0) {
            listContent.listMessage.contextInfo = contextInfo;
        }

        const msg = await this.utils.generateWAMessageFromContent(
            jid,
            listContent,
            { quoted, userJid: this.userJid }
        );

        await this.relayMessage(jid, msg.message, { messageId: msg.key.id });

        return msg;
    }

    async handleGroupStory(content, jid, quoted) {
        if (!isJidGroup(jid)) throw new Error('Group Story messages must be sent to a group JID');
        const data = content.groupStatusMessage || content.groupStoryMessage;
        if (!data || typeof data !== 'object') throw new Error('Invalid group story content');
        const story = data.message || await this.utils.generateWAMessageContent(
            data.image || data.video || data.text ? data : { ...data, text: data.caption },
            { upload: this.waUploadToServer, userJid: this.userJid }
        );
        const msg = this.utils.generateWAMessageFromContent(jid, {
            groupStatusMessageV2: { message: story }
        }, { quoted, userJid: this.userJid });
        await this.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;
    }
}

module.exports = yaoii;
