const mongoose = global.mongoose || require('mongoose');

const favoriteBookSchema = new mongoose.Schema(
  {
    userObjectID: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'user',
      default: null,
      index: true
    },
    userID: {
      type: String,
      default: '',
      trim: true,
      index: true
    },
    userEmail: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      index: true
    },
    bookObjectID: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'flipbook',
      required: true,
      index: true
    },
    bookVId: {
      type: String,
      required: true,
      trim: true,
      index: true
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

favoriteBookSchema.index({ userEmail: 1, bookVId: 1 });
favoriteBookSchema.index({ userObjectID: 1, bookVId: 1 });

module.exports =
  mongoose.models.FavoriteBook ||
  mongoose.model('FavoriteBook', favoriteBookSchema, 'favoritebooks');
