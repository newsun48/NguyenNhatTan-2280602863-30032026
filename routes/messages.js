var express = require('express');
var router = express.Router();
let mongoose = require('mongoose');
let { checkLogin } = require('../utils/authHandler.js');
let messageModel = require('../schemas/messages');
let userModel = require('../schemas/users');

router.get('/:userId', checkLogin, async function (req, res, next) {
    try {
        let currentUserId = req.userId;
        let otherUserId = req.params.userId;

        if (!mongoose.Types.ObjectId.isValid(otherUserId)) {
            res.status(400).send({ message: 'userId khong hop le' });
            return;
        }

        let otherUser = await userModel.findOne({
            _id: otherUserId,
            isDeleted: false
        });

        if (!otherUser) {
            res.status(404).send({ message: 'nguoi dung khong ton tai' });
            return;
        }

        let messages = await messageModel.find({
            $or: [
                {
                    from: currentUserId,
                    to: otherUserId
                },
                {
                    from: otherUserId,
                    to: currentUserId
                }
            ]
        }).sort({ createdAt: 1 }).populate([
            {
                path: 'from',
                select: 'username email fullName avatarUrl'
            },
            {
                path: 'to',
                select: 'username email fullName avatarUrl'
            }
        ]);

        res.send(messages);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

router.post('/', checkLogin, async function (req, res, next) {
    try {
        let from = req.userId;
        let { to, messageContent, text, file } = req.body;

        if (!mongoose.Types.ObjectId.isValid(to)) {
            res.status(400).send({ message: 'to khong hop le' });
            return;
        }

        if (from == to) {
            res.status(400).send({ message: 'khong the gui tin nhan cho chinh minh' });
            return;
        }

        let receiver = await userModel.findOne({
            _id: to,
            isDeleted: false
        });

        if (!receiver) {
            res.status(404).send({ message: 'nguoi nhan khong ton tai' });
            return;
        }

        if (!messageContent) {
            if (file) {
                messageContent = {
                    type: 'file',
                    text: file
                };
            } else {
                messageContent = {
                    type: 'text',
                    text: text
                };
            }
        }

        if (!messageContent || !messageContent.type || !messageContent.text) {
            res.status(400).send({ message: 'messageContent khong hop le' });
            return;
        }

        if (typeof messageContent.text !== 'string' || messageContent.text.trim().length === 0) {
            res.status(400).send({ message: 'noi dung tin nhan khong hop le' });
            return;
        }

        if (!['file', 'text'].includes(messageContent.type)) {
            res.status(400).send({ message: 'type chi ho tro file hoac text' });
            return;
        }

        if (messageContent.type === 'file') {
            let filePath = messageContent.text.trim();
            if (!filePath.includes('/') && !filePath.includes('\\')) {
                res.status(400).send({ message: 'file message phai la duong dan file' });
                return;
            }
        }

        let newMessage = new messageModel({
            from: from,
            to: to,
            messageContent: {
                type: messageContent.type,
                text: messageContent.text.trim()
            }
        });

        let result = await newMessage.save();
        result = await result.populate([
            {
                path: 'from',
                select: 'username email fullName avatarUrl'
            },
            {
                path: 'to',
                select: 'username email fullName avatarUrl'
            }
        ]);

        res.send(result);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

router.get('/', checkLogin, async function (req, res, next) {
    try {
        let currentUserId = new mongoose.Types.ObjectId(req.userId);

        let messages = await messageModel.aggregate([
            {
                $match: {
                    $or: [
                        { from: currentUserId },
                        { to: currentUserId }
                    ]
                }
            },
            {
                $addFields: {
                    otherUser: {
                        $cond: [
                            { $eq: ['$from', currentUserId] },
                            '$to',
                            '$from'
                        ]
                    }
                }
            },
            {
                $sort: {
                    createdAt: -1,
                    _id: -1
                }
            },
            {
                $group: {
                    _id: '$otherUser',
                    latestMessage: { $first: '$$ROOT' }
                }
            },
            {
                $lookup: {
                    from: 'users',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'user'
                }
            },
            {
                $unwind: '$user'
            },
            {
                $match: {
                    'user.isDeleted': false
                }
            },
            {
                $lookup: {
                    from: 'users',
                    localField: 'latestMessage.from',
                    foreignField: '_id',
                    as: 'fromUser'
                }
            },
            {
                $lookup: {
                    from: 'users',
                    localField: 'latestMessage.to',
                    foreignField: '_id',
                    as: 'toUser'
                }
            },
            {
                $unwind: '$fromUser'
            },
            {
                $unwind: '$toUser'
            },
            {
                $project: {
                    _id: '$latestMessage._id',
                    from: {
                        _id: '$fromUser._id',
                        username: '$fromUser.username',
                        email: '$fromUser.email',
                        fullName: '$fromUser.fullName',
                        avatarUrl: '$fromUser.avatarUrl'
                    },
                    to: {
                        _id: '$toUser._id',
                        username: '$toUser.username',
                        email: '$toUser.email',
                        fullName: '$toUser.fullName',
                        avatarUrl: '$toUser.avatarUrl'
                    },
                    messageContent: '$latestMessage.messageContent',
                    createdAt: '$latestMessage.createdAt',
                    updatedAt: '$latestMessage.updatedAt',
                    user: {
                        _id: '$user._id',
                        username: '$user.username',
                        email: '$user.email',
                        fullName: '$user.fullName',
                        avatarUrl: '$user.avatarUrl'
                    }
                }
            },
            {
                $sort: {
                    createdAt: -1
                }
            }
        ]);

        res.send(messages);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

module.exports = router;
